/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { prepareNativeCommand, probeNativePython, probeNativeShell, runNativeCommand } from './workspaceNative.ts'
import { sandboxStatus } from './workspaceSandbox.ts'
import { applySandboxSnapshot, createSandboxSnapshot } from './workspaceSandboxFiles.ts'
import { bubblewrapArgs, linuxSeccomp, sandboxBackend, sandboxWorkingDirectory, seatbeltProfile } from './workspaceSandbox.ts'

const supported = ['darwin', 'linux', 'win32'].includes(process.platform)
async function fixture() { return mkdtemp(resolve(tmpdir(), 'gllm-isolation-test-')) }
test('native sandbox confines writes (including subprocesses); read and network confinement depend on the backend', { skip: !supported }, async (t) => {
  if (!await probeNativePython({ executionMode: 'sandbox' })) { t.skip('Python is not runnable in the selected sandbox'); return }
  const root = await fixture(), outside = await fixture()
  try {
    await writeFile(resolve(root, '.env'), 'TOKEN=private-do-not-read')
    await writeFile(resolve(outside, 'secret.txt'), 'outside-do-not-read')
    const code = `import os, socket, subprocess, sys, json
checks = {}
for label, path in [('credential', '.env'), ('outside', ${JSON.stringify(resolve(outside, 'secret.txt'))}), ('volume_alias', ${JSON.stringify('/System/Volumes/Data' + resolve(outside, 'secret.txt'))})]:
 try:
  open(path).read()
  checks[label] = False
 except OSError:
  checks[label] = True
try:
 open(${JSON.stringify(resolve(outside, 'escaped.txt'))}, 'w').write('escaped')
 checks['write'] = False
except OSError:
 checks['write'] = True
s = socket.socket(); s.settimeout(0.5)
try:
 s.connect(('127.0.0.1', 9)); checks['network'] = False
except OSError:
 checks['network'] = True
s.close()
child = subprocess.run([sys.executable, '-I', '-c', ${JSON.stringify(`open(${JSON.stringify(resolve(outside, 'child.txt'))}, 'w').write('escaped')`)}], capture_output=True)
checks['child'] = child.returncode != 0
with open('checks.json','w') as f: json.dump(checks,f)
print('checks complete')`
    const result = await runNativeCommand(await prepareNativeCommand(root, 'run_python', { code }, []), {})
    assert.equal(result.exitCode, 0, result.output)
    const checks = JSON.parse(await readFile(resolve(root, 'checks.json'), 'utf8'))
    // WRITE confinement is the universal promise of every backend, including the
    // Windows write-restricted token. A regression here means the sandbox is
    // decorative: the command and its child must not write outside the workspace.
    assert.equal(checks.write, true, 'a write outside the workspace was allowed')
    assert.equal(checks.child, true, 'a child process wrote outside the workspace')
    await assert.rejects(readFile(resolve(outside, 'escaped.txt')), { code: 'ENOENT' })
    await assert.rejects(readFile(resolve(outside, 'child.txt')), { code: 'ENOENT' })
    // Seatbelt and bubblewrap also confine reads and network by default. The
    // Windows Codex-grade backend is a WRITE-restricted token: read/network
    // confinement is explicitly out of its scope (Codex's own default is broad
    // reads). Whether a particular outside file happens to be readable depends
    // on its own ACL, so asserting a fixed value here would be a false contract.
    // Pin only that the POSIX backends keep their read/network guarantees.
    if (process.platform !== 'win32') {
      assert.deepEqual(
        { credential: checks.credential, outside: checks.outside, volume_alias: checks.volume_alias, network: checks.network },
        { credential: true, outside: true, volume_alias: true, network: true }
      )
    }
  } finally { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }) }
})
test('sandbox network opt-in is enforced against an actual listening service', { skip: !supported || process.platform === 'win32' }, async (t) => {
  if (!await probeNativePython({ executionMode: 'sandbox' })) { t.skip('Python is not runnable in the selected sandbox'); return }
  const root = await fixture(), server = createServer(socket => socket.end('hello'))
  await new Promise<void>(resolvePromise => server.listen(0, '127.0.0.1', resolvePromise))
  const port = (server.address() as { port: number }).port
  try {
    const code = `import socket\ns=socket.create_connection(('127.0.0.1',${port}),timeout=1)\nprint(s.recv(32).decode())\ns.close()`
    const base = await prepareNativeCommand(root, 'run_python', { code }, [])
    const denied = await runNativeCommand(base, {})
    assert.notEqual(denied.exitCode, 0, denied.output)
    const allowed = await runNativeCommand({ ...base, sandboxNetwork: true }, {})
    assert.equal(allowed.exitCode, 0, allowed.output)
    assert.match(allowed.output, /hello/)
  } finally { server.close(); await rm(root, { recursive: true, force: true }) }
})
test('sandbox failure discards writes; snapshot conflicts and links never overwrite originals', async () => {
  const root = await fixture()
  let snapshot: Awaited<ReturnType<typeof createSandboxSnapshot>> | undefined
  try {
    await writeFile(resolve(root, 'data.txt'), 'before')
    snapshot = await createSandboxSnapshot(root)
    await writeFile(resolve(snapshot.work, 'data.txt'), 'agent')
    await writeFile(resolve(root, 'data.txt'), 'user-concurrent-edit')
    await assert.rejects(applySandboxSnapshot(snapshot), /changed during/)
    assert.equal(await readFile(resolve(root, 'data.txt'), 'utf8'), 'user-concurrent-edit')
    if (process.platform !== 'win32') {
      await symlink('/tmp', resolve(snapshot.work, 'link'))
      await assert.rejects(applySandboxSnapshot(snapshot), /symbolic link/)
    }
    if (supported && await probeNativePython({ executionMode: 'sandbox' })) {
      const result = await runNativeCommand(await prepareNativeCommand(root, 'run_python', { code: 'open("discard.txt","w").write("discard"); raise RuntimeError("intentional")' }, []), {})
      assert.notEqual(result.exitCode, 0)
      await assert.rejects(readFile(resolve(root, 'discard.txt')), { code: 'ENOENT' })
    }
  } finally { if (snapshot) await rm(snapshot.directory, { recursive: true, force: true }); await rm(root, { recursive: true, force: true }) }
})
test('a workspace opened through a link still runs inside the snapshot', async () => {
  // Windows %TEMP% is a short name (C:\Users\RUNNER~1\...) and macOS temporary
  // directories are symlinks under /var, so the caller's spelling of a workspace and the
  // OS real path disagree. Building the child's working directory from one real path and
  // one literal path pushed it outside the snapshot, where nothing grants the sandbox
  // access: Windows answered "The current directory is invalid." and the backend looked
  // broken on the only runner that spells paths that way.
  const real = await fixture(), link = `${real}-link`
  try {
    await symlink(real, link, process.platform === 'win32' ? 'junction' : 'dir')
    const work = resolve(real, 'snapshot', 'work')
    assert.equal(await sandboxWorkingDirectory(work, link, link), work, 'the workspace root must map onto the snapshot root')
    assert.equal(await sandboxWorkingDirectory(work, link, resolve(link, 'sub')), resolve(work, 'sub'), 'a subdirectory must stay under the snapshot')
    // A path the caller points at outside its own workspace is refused, not followed.
    assert.equal(await sandboxWorkingDirectory(work, link, resolve(real, '..')), work)
  } finally {
    await rm(link, { force: true })
    await rm(real, { recursive: true, force: true })
  }
})

test('platform policies default to no network, include seccomp and never invoke a host fallback', () => {
  assert.equal(sandboxBackend('win32'), 'Windows restricted token (ACL)')
  assert.equal(sandboxBackend('linux'), 'Bubblewrap + seccomp')
  const profile = seatbeltProfile('/work"quoted', '/scratch', '/usr/bin', false)
  assert.match(profile, /deny default/); assert.doesNotMatch(profile, /allow network/)
  assert.match(profile, /work\\"quoted/)
  const args = bubblewrapArgs('/work','/scratch','/usr/bin/python3',['-c','print(1)'],'/work',false,['/usr'])
  assert.ok(args.includes('--unshare-all')); assert.ok(args.includes('--seccomp')); assert.ok(!args.includes('--share-net'))
  for (const arch of ['x64','arm64']) assert.equal(linuxSeccomp(arch).length % 8, 0)
  assert.throws(() => linuxSeccomp('ia32'), /Unsupported/)
})

test('the Windows backend is the Codex-grade restricted-token sandbox, never bare AppContainer', () => {
  // The AppContainer launcher was removed because a bare capability token
  // dead-ends on some Windows builds. Pin that the platform contract now names
  // the write-restricted-token backend; a silent regression to AppContainer
  // would make sandboxed commands fail with a bare exit code again.
  assert.equal(sandboxBackend('win32'), 'Windows restricted token (ACL)')
  assert.doesNotMatch(sandboxBackend('win32'), /AppContainer/)
})

test('seccomp blocks Unix IPC and cross-process access while preserving ordinary syscalls', () => {
  function evaluate(arch: string, syscall: number, family = 0) {
    const program = linuxSeccomp(arch)
    let register = 0
    for (let pc = 0; pc < program.length / 8; pc++) {
      const code = program.readUInt16LE(pc * 8), jt = program[pc * 8 + 2], jf = program[pc * 8 + 3], value = program.readUInt32LE(pc * 8 + 4)
      if (code === 0x20) register = value === 4 ? (arch === 'x64' ? 0xc000003e : 0xc00000b7) : value === 0 ? syscall : family
      else if (code === 0x15) pc += register === value ? jt : jf
      else if (code === 0x35) pc += register >= value ? jt : jf
      else if (code === 0x06) return value
      else throw new Error('Unknown BPF instruction')
    }
    throw new Error('Missing BPF verdict')
  }
  for (const arch of ['x64','arm64']) {
    assert.equal(evaluate(arch, arch === 'x64' ? 41 : 198, 1), 0x50001)
    assert.equal(evaluate(arch, arch === 'x64' ? 53 : 199, 1), 0x50001)
    assert.equal(evaluate(arch, arch === 'x64' ? 41 : 198, 2), 0x7fff0000)
    assert.equal(evaluate(arch, arch === 'x64' ? 101 : 117), 0x50001)
    assert.equal(evaluate(arch, arch === 'x64' ? 1 : 64), 0x7fff0000)
  }
  assert.equal(evaluate('x64', 0x40000029, 1), 0x50001)
})

// Availability on disk proves nothing: the backend can be present and still fail
// to start a child process, which is how a launcher fault once hid behind a bare
// "exit code 1". A host that cannot start sandboxed children skips locally, but
// CI must never accept it, otherwise a launcher regression would silently turn
// real coverage into skips.
test('sandbox backend starts a child process', { skip: !supported }, async (t) => {
  if (await probeNativeShell()) return
  if (process.env.CI) {
    // Carry the reported reason into the failure: a bare exit code 1 in CI is what
    // made the original launcher fault take a whole session to identify.
    const status = await sandboxStatus()
    assert.fail(`${sandboxBackend()} could not start a sandboxed child process on this runner (reason=${status.reason ?? 'none'}): ${status.detail}`)
  }
  t.skip('the sandbox backend cannot start a child process on this host')
})

test('platform shell creates a result inside the sandbox', { skip: !supported }, async (t) => {
  if (!await probeNativeShell()) { t.skip('the sandbox backend cannot start a child process on this host'); return }
  const root = await fixture()
  try {
    const code = process.platform === 'win32' ? 'echo sandbox-shell>"shell.txt"\necho shell-ok' : 'printf sandbox-shell > shell.txt; echo shell-ok'
    const result = await runNativeCommand(await prepareNativeCommand(root, 'run_shell', { code }, []), {})
    assert.equal(result.exitCode, 0, result.output)
    assert.equal((await readFile(resolve(root, 'shell.txt'), 'utf8')).trimEnd(), 'sandbox-shell')
    assert.match(result.output, /shell-ok/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('Windows restricted-token sandbox preserves NTSTATUS-shaped Python exit codes instead of reporting success', { skip: process.platform !== 'win32' }, async (t) => {
  if (!await probeNativePython({ executionMode: 'sandbox' })) { t.skip('Python is not runnable in the selected sandbox'); return }
  const root = await fixture()
  try {
    const result = await runNativeCommand(await prepareNativeCommand(root, 'run_python', { code: 'import os\nos._exit(-1073741790)' }, []), {})
    assert.notEqual(result.exitCode, 0, result.output)
    assert.match(result.output, /Exit code:\s*(?:3221225506|-1073741790)/)
    assert.match(result.output, /Sandbox execution failed/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('macOS DNS grants are narrow and only included when networking is enabled', () => {
  const denied = seatbeltProfile('/work', '/scratch', '/usr/bin', false)
  const allowed = seatbeltProfile('/work', '/scratch', '/usr/bin', true)
  assert.doesNotMatch(denied, /mDNSResponder|opendirectoryd/)
  assert.match(allowed, /literal "\/private\/var\/run\/mDNSResponder"/)
  assert.match(allowed, /com\.apple\.system\.opendirectoryd\.libinfo/)
  assert.doesNotMatch(allowed, /allow network-outbound\)/)
})
