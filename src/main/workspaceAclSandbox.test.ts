/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve, sep } from 'node:path'
import {
  ACL_MODE,
  ACL_RUNNER_FAILURE_EXIT,
  ACL_RUNNER_FAILURE_SIGNATURE,
  aclInsideWorkspace,
  aclLaunchArgs,
  aclNodeExecutable,
  aclRuntimeCandidates,
  aclRunnerArgs,
  aclRunnerFailed,
  parseAclRunnerFailure,
} from './workspaceAclSandbox.ts'

test('ACL runner argv pins the stable flag contract', () => {
  const args = aclRunnerArgs('C:\\ws', 'C:\\tmp', ACL_MODE, 'python.exe', ['-c', 'print(1)'])
  assert.deepEqual(args, [
    '--workspace', 'C:\\ws',
    '--temp', 'C:\\tmp',
    '--mode', 'workspace-write',
    '--', 'python.exe', '-c', 'print(1)',
  ])
  // A read-only call must never smuggle a capability grant through.
  assert.equal(aclRunnerArgs('w', 't', 'read-only', 'cmd', [])[5], 'read-only')
})

test('runner argv keeps the wrapped command verbatim, including empty and quoted args', () => {
  const args = aclRunnerArgs('w', 't', ACL_MODE, 'cmd.exe', ['/d', '/s', '/c', '', 'a "b" c'])
  assert.deepEqual(args.slice(7), ['cmd.exe', '/d', '/s', '/c', '', 'a "b" c'])
})

test('fail-closed signature is parsed from mixed runner output', () => {
  const noise = 'some stdout\r\n' + `${ACL_RUNNER_FAILURE_SIGNATURE}: CreateRestrictedToken failed (Win32 5)\r\n` + 'trailing'
  assert.equal(parseAclRunnerFailure(noise), 'CreateRestrictedToken failed (Win32 5)')
  assert.equal(parseAclRunnerFailure(`${ACL_RUNNER_FAILURE_SIGNATURE}:`), '')
  assert.equal(parseAclRunnerFailure('normal command error only'), undefined)
})

test('a runner failure is detected by signature or reserved exit code', () => {
  assert.equal(aclRunnerFailed({ stderr: `${ACL_RUNNER_FAILURE_SIGNATURE}: bad args`, exitCode: 127 }), true)
  assert.equal(aclRunnerFailed({ stderr: '', exitCode: ACL_RUNNER_FAILURE_EXIT }), true)
  // A child's own 127 with no signature is still treated as a runner failure
  // because the runner reserves 127; this is fail-closed by design.
  assert.equal(aclRunnerFailed({ stderr: 'child exited', exitCode: 1 }), false)
})

test('launch args prepend the runner path before the argv contract', () => {
  const argv = aclLaunchArgs({ runner: 'C:\\runtime\\runner.js', node: 'node.exe' }, ['--workspace', 'w'])
  assert.deepEqual(argv, ['C:\\runtime\\runner.js', '--workspace', 'w'])
})

test('workspace cwd boundary accepts the root and descendants, rejects siblings and traversal', () => {
  const root = process.platform === 'win32' ? 'C:\\ws' : '/ws'
  const sep = process.platform === 'win32' ? '\\' : '/'
  assert.equal(aclInsideWorkspace(root, root), true)
  assert.equal(aclInsideWorkspace(root, root + sep + 'sub'), true)
  assert.equal(aclInsideWorkspace(root, root + sep + 'a' + sep + 'b'), true)
  assert.equal(aclInsideWorkspace(root, root + '-evil'), false)
  assert.equal(aclInsideWorkspace(root, resolve(root, '..', 'outside')), false)
})

test('node discovery prefers runtime binary then PATH, ignoring empty entries', () => {
  const name = process.platform === 'win32' ? 'node.exe' : 'node'
  const found = aclNodeExecutable(`${process.cwd()}${delimiterForTest()}${''}`)
  // Whatever the host has, the result must be a path to the platform's node name or absent.
  if (found) assert.ok(found.endsWith(name), `${found} must end with ${name}`)
  // With an empty PATH the only legitimate answer is the runtime's own binary,
  // which exists on CI/packaged builds but not on every dev machine. Asserting
  // `undefined` here would be environment-dependent and failed all three CI
  // platforms. What must never happen is finding a host PATH binary anyway.
  const runtimeOnly = aclNodeExecutable('')
  if (runtimeOnly) {
    assert.ok(
      aclRuntimeCandidates().some(dir => runtimeOnly.startsWith(resolve(dir) + sep)),
      `${runtimeOnly} must come from the prepared runtime, not from PATH`
    )
  }
})

function delimiterForTest(): string {
  return process.platform === 'win32' ? ';' : ':'
}
