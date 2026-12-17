import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// A single long line in a message (a JSON blob pasted into a code block, a
// minified log, a base64 payload) used to widen the whole chat panel: the grid
// track sized itself to the widest content, the composer stretched with it, and
// the model picker ended up thousands of pixels to the right, clipped by the
// panel's overflow. These assertions pin the declarations that keep the track at
// the window width and hand the overflow to the code block instead.
//
// Media queries describe the deliberately stacked small-screen layout, so they
// are stripped first: what matters here is the desktop rule set, which the app
// window (1100px minimum) always uses.
function withoutMediaQueries(css: string): string {
  let out = ''
  let index = 0
  while (index < css.length) {
    const at = css.indexOf('@media', index)
    if (at === -1) {
      out += css.slice(index)
      break
    }
    out += css.slice(index, at)
    const open = css.indexOf('{', at)
    assert.ok(open !== -1, 'unterminated @media block in styles.css')
    let depth = 0
    let cursor = open
    for (; cursor < css.length; cursor += 1) {
      if (css[cursor] === '{') depth += 1
      else if (css[cursor] === '}') {
        depth -= 1
        if (depth === 0) break
      }
    }
    index = cursor + 1
  }
  return out
}

const stylesheet = withoutMediaQueries(readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8'))

function ruleBody(selector: string): string {
  const pattern = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)
  const match = stylesheet.match(pattern)
  assert.ok(match, `${selector} must be declared in styles.css`)
  return match[1]
}

test('the chat panel clamps its column so long content cannot widen it', () => {
  const body = ruleBody('.chat-panel')
  assert.match(
    body,
    /grid-template-columns:\s*minmax\(\s*0\s*,\s*1fr\s*\)/,
    'an auto column sizes to its widest item, which lets one long line push the composer controls off screen'
  )
})

test('the message viewport may shrink below its content width', () => {
  const body = ruleBody('.message-viewport')
  assert.match(
    body,
    /min-width:\s*0/,
    'a flex/grid item defaults to min-width auto, so it would still resist shrinking to the panel width'
  )
})

test('long code lines scroll inside the block instead of overflowing the panel', () => {
  const body = ruleBody('.markdown-body pre')
  assert.match(body, /overflow-x:\s*auto/, 'the block needs its own horizontal scrollbar')
  assert.match(body, /white-space:\s*pre\b/, 'code must not be re-wrapped to fit')
})

// The composer toolbar is where the window width runs out first: at the 1100px
// minimum the tool row alone is ~345px. Letting it wrap moved the model picker
// and the send button onto a second line, which reads as a broken layout rather
// than a narrow one. The model name truncates instead.
test('the composer toolbar keeps one row and its controls keep their size', () => {
  assert.match(ruleBody('.composer-toolbar'), /flex-wrap:\s*nowrap/)

  const send = ruleBody('.send-button')
  assert.match(send, /flex:\s*0\s+0\s+auto/, 'a shrinkable send button loses its shape when space runs out')
  assert.match(send, /width:\s*36px/, 'the send button was reduced to give the model name room')

  const modelName = ruleBody('.composer-model-picker .model-dropdown-current strong')
  assert.match(modelName, /max-width:\s*100%/, 'without a width cap the name is clipped instead of ellipsised')
})

// Paid and free models used to be spelled out next to the model name. The words
// are gone from the toolbar, so the colour of the name is now the only visual
// difference -- if both rules ever collapse to the same colour the distinction
// disappears silently.
test('the model name colour still tells paid from free', () => {
  const paid = ruleBody('.composer-model-picker .model-current-name.tier-paid')
  const free = ruleBody('.composer-model-picker .model-current-name.tier-free')
  const shell = /hsl\(var\((--[\w-]+)\)\)/
  const paidColor = paid.match(shell)?.[1]
  const freeColor = free.match(shell)?.[1]
  assert.ok(paidColor, 'the paid tier must set a colour on the name')
  assert.ok(freeColor, 'the free tier must set a colour on the name')
  assert.notEqual(paidColor, freeColor, 'paid and free must not share a colour')
})

// A retrying run fills the log with identical rows and looks frozen. The notice
// sweeps a highlight through the text so it reads as active; the sweep is pure
// decoration, so it must switch off for users who ask for reduced motion.
test('the model retry notice sweeps its label and can be turned off', () => {
  const sweep = ruleBody('.retry-sweep')
  // Anchored at the line start: '-webkit-background-clip: text' also contains the
  // unprefixed substring, so a loose match would pass without the real rule.
  assert.ok(sweep.includes('\n  background-clip: text'), 'the highlight has to travel inside the glyphs, not across the row')
  assert.ok(sweep.includes('animation: retry-sheen'), 'without the animation the row looks static again')

  // The override lives in its own media block right after the rule set, so the
  // window starts at the rule and is long enough to reach the block.
  const raw = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const from = raw.indexOf('.retry-sweep')
  const window = raw.slice(from, from + 2400)
  assert.ok(window.includes('prefers-reduced-motion: reduce'), 'the sweep needs a reduced-motion override')
  assert.ok(window.includes('animation: none'), 'reduced motion must stop the sweep')
  assert.ok(window.includes('-webkit-text-fill-color: currentColor'), 'a transparent fill would leave reduced-motion users with no text at all')
})

// Opening the activity panel is a read-only action. It used to reserve 236px of
// right padding on the message column, so every bubble and the composer re-flowed
// to the left the moment the panel opened — the conversation appeared to jump.
// The panel is an overlay: absolute, above the messages, no width reservation.
test('the activity panel floats over the conversation without reflowing it', () => {
  assert.ok(
    !stylesheet.includes('has-activity-panel > .messages'),
    'reserving horizontal space for the panel moves the whole conversation when it opens'
  )
  const panel = ruleBody('.agent-activity-panel')
  assert.match(panel, /position:\s*absolute/, 'the panel must be taken out of flow, not placed beside the messages')
})

// An agent question belongs to the current run: it renders at the bottom of the
// conversation, in the composer area, and must not be a fixed overlay that hides
// the messages the question is about.
test('an inline agent question participates in the chat layout', () => {
  const inline = ruleBody('.workspace-interaction-inline')
  assert.match(inline, /width:\s*100%/, 'the inline question must fill the composer width')
  assert.doesNotMatch(inline, /position:\s*fixed/, 'a fixed card would behave like the modal it replaced')
  assert.doesNotMatch(inline, /position:\s*absolute/)
})

// The question card sits directly above the composer, so every extra line of
// option height is conversation the user cannot see. A four-option question used
// to be ~35px per option; each one is now a single row: the label never wraps,
// the description takes the leftover width and truncates (full text is in the
// button's `title`), and the list gap is tightened to match.
test('the inline question keeps every option on one line', () => {
  const option = ruleBody('.workspace-interaction-inline .interaction-option')
  assert.match(option, /display:\s*flex/, 'a grid option stacks the label over its description')
  assert.match(option, /align-items:\s*center/)
  const label = ruleBody('.workspace-interaction-inline .interaction-option-head strong')
  assert.match(label, /white-space:\s*nowrap/, 'a wrapping label silently grows the card')
  assert.match(label, /text-overflow:\s*ellipsis/)
  const description = ruleBody('.workspace-interaction-inline .interaction-option small')
  assert.match(description, /white-space:\s*nowrap/)
  assert.match(description, /text-overflow:\s*ellipsis/)
})

// A long answer quote or six options made the card taller than its ceiling, and
// the scroll used to live on the card itself — so "暂时跳过" sat below the fold.
// The scroll belongs to the middle section; the actions keep their own row.
test('the inline question scrolls its body, not its actions', () => {
  const card = ruleBody('.workspace-interaction-inline')
  assert.match(card, /overflow:\s*hidden/, 'a scrolling card takes the submit button with it')
  assert.doesNotMatch(card, /overflow-y:\s*auto/)
  const body = ruleBody('.workspace-interaction-inline > .interaction-body')
  assert.match(body, /overflow-y:\s*auto/, 'the middle section is what scrolls')
  assert.match(body, /flex:\s*1 1 auto/, 'without this the body cannot shrink below its content')
  const footer = ruleBody('.workspace-interaction-inline > footer')
  assert.match(footer, /flex:\s*0 0 auto/, 'the action row must keep its full height')
  assert.doesNotMatch(footer, /position:\s*sticky/, 'a sticky footer covers the options it floats over')
})

// A checklist is read top to bottom, one step per line. The lifecycle labels
// were short enough for a wrapped multi-column grid, but a model-written plan
// carries real titles; 125px columns turned those into stacked fragments that
// look like a different step each. The panel's own list is already one column.
test('the task checklist is one step per line, not a wrapped grid of columns', () => {
  const steps = ruleBody('.agent-plan-steps')
  assert.match(steps, /grid-template-columns:\s*minmax\(\s*0\s*,\s*1fr\s*\)/, 'auto-fit columns shred long step titles')
  assert.doesNotMatch(steps, /auto-fit|auto-fill/, 'a repeating track sizes to the widest title and wraps the rest')
  assert.match(ruleBody('.agent-plan-step > span:last-child'), /min-width:\s*0/, 'without this the title cannot shrink and pushes the row wide')
})

// The model puts the repository summary in `context`, which used to render as a
// bordered, height-capped code preview. Long prose was clipped to one line and
// sat inside a box; it belongs in the normal text flow right under the header.
test("an interaction context wraps as prose instead of a clipped code box", () => {
  const dialog = readFileSync(new URL("../renderer/src/WorkspaceInteractionDialog.tsx", import.meta.url), "utf8")
  assert.match(dialog, /<p className="interaction-context">\{request\.context\}<\/p>/, "the context must render as a paragraph")
  assert.doesNotMatch(dialog, /<pre className="workspace-code-preview"><code>\{request\.context\}/, "a code preview clips long prose into a narrow box")
  const context = ruleBody(".interaction-context")
  assert.match(context, /white-space:\s*pre-wrap/, "explicit newlines must survive")
  assert.match(context, /overflow-wrap:\s*anywhere/, "a long unbroken token must not widen the card")
  assert.doesNotMatch(context, /border:/, "a box is the complaint")
  assert.doesNotMatch(context, /max-height:/, "a height cap hides the rest of the sentence")
  assert.doesNotMatch(context, /overflow:\s*(auto|hidden)/, "the question body already scrolls")
})

// A running agent only needs a subtle cue, not a wall of repeated tool rows.
// The sweep must use semantic theme variables so light, dark and gold all work.
test('the active-text shimmer follows the current theme', () => {
  const shimmer = ruleBody('.thinking-shimmer::after')
  assert.match(shimmer, /background:[^;]*var\(--primary\)/, "hardcoded hues would break the gold and light themes")
  assert.match(shimmer, /animation:\s*thinking-shimmer-sweep/)
  assert.ok(stylesheet.includes('@keyframes thinking-shimmer-sweep'))
  // The sweep must be a composited transform. Animating background-position
  // repaints the layer every frame and makes the macOS transparent quick
  // window flicker, so keep it off the shimmer and off the plan bar too.
  assert.ok(!shimmer.includes('background-position'), "the shimmer must not animate background-position")
  assert.match(stylesheet, /@keyframes thinking-shimmer-sweep\s*\{[^}]*transform:/)
  const planBar = ruleBody('.aap-plan.is-running .aap-plan-bar > i::after')
  assert.ok(!planBar.includes('background-position'), "the plan bar sweep must be composited too")
  assert.match(planBar, /animation:\s*aap-bar-sweep/)
  assert.match(stylesheet, /@keyframes aap-bar-sweep\s*\{[^}]*transform:/)
  const rawStylesheet = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8')
  assert.match(rawStylesheet, /prefers-reduced-motion[\s\S]*thinking-shimmer::after[^}]*animation:\s*none/)
})

// Day cells now fill the whole card width, so they must derive their height
// from their width. The weekday axis and month labels share the same grid as
// the cells; that keeps every row aligned at any drawer width.
test("token activity renders square full-width cells in one shared grid", () => {
  const styles = readFileSync(new URL("../renderer/src/styles.css", import.meta.url), "utf8")
  const cell = styles.match(/\.usage-heatmap-day,\s*\.usage-period-cell \{[^}]*\}/)?.[0] ?? ""
  assert.match(cell, /width:\s*100%/, "day cells fill their column")
  assert.match(cell, /aspect-ratio:\s*1/, "day cells stay square instead of becoming bars")
  assert.match(cell, /max-width:\s*22px/, "cells stay a comfortable size instead of filling a huge square")
  assert.doesNotMatch(cell, /height:\s*[0-9]+px/, "a fixed height would break the square aspect ratio")
  const grid = ruleBody(".usage-heatmap")
  assert.match(grid, /width:\s*100%/, "the heatmap fills the activity card")
  const component = readFileSync(new URL("../renderer/src/UsageAnalytics.tsx", import.meta.url), "utf8")
  assert.match(component, /className="usage-heatmap-weekday"/, "a weekday axis shares the day grid")
  assert.match(component, /className="usage-heatmap-month"/, "month labels share the day grid")
  assert.match(component, /gridColumn: 1, gridRow: index \+ 2/, "weekday rows are placed explicitly")
  assert.match(component, /gridRow: '2 \/ span 7'/, "each week occupies exactly seven rows")
  assert.match(component, /usage-heatmap-day empty/, "blank cells align days to real weekdays")
})

// Day / month / year are the three aggregation levels of the same activity
// data; the switch must expose all three and the daily data must cover a year
// so the month and year views have something to show.
test("token activity offers day, month and year views", () => {
  const component = readFileSync(new URL("../renderer/src/UsageAnalytics.tsx", import.meta.url), "utf8")
  assert.match(component, /className="usage-range-switch"/, "the range switch stays in the card header")
  assert.match(component, /\['day', 'month', 'year'\]/, "all three time ranges are offered")
  assert.match(component, /aggregatePeriods\(stats\.days, 'month'/, "month view aggregates daily buckets")
  assert.match(component, /aggregatePeriods\(stats\.days, 'year'/, "year view aggregates daily buckets")
  assert.match(component, /usage-period-grid--\$\{activityRange\}/, "period views render their own full-width grid")
  assert.match(component, /slice\(-168\)/, "24 weeks of small cells fill the card width")
  const app = readFileSync(new URL("../renderer/src/App.tsx", import.meta.url), "utf8")
  assert.match(app, /calculateLocalUsageStats\([\s\S]{0,200}366\)/, "a full year of daily data is collected")
  for (const locale of ["zh-CN.json", "en-US.json"]) {
    const source = readFileSync(new URL(`../shared/locales/${locale}`, import.meta.url), "utf8")
    for (const key of ["viewDay", "viewMonth", "viewYear", "last24Weeks", "last12Months", "byYear", "periodDetail"]) {
      assert.match(source, new RegExp(`"${key}"`), `${locale} keeps the ${key} label`)
    }
  }
})

// The folder authorization panel used to stack up to five overlapping hints
// ("only reads and writes here", "nothing is copied", "add a folder or drop",
// etc.). Now the accent color itself marks the folders the assistant may
// read and write; no explanatory sentence belongs in the panel.
test("folder authorization panel uses accent color instead of explanatory hints", () => {
  const panel = readFileSync(new URL("../renderer/src/WorkspaceFilesPanel.tsx", import.meta.url), "utf8")
  assert.doesNotMatch(panel, /workspace-files-hint|workspaceFiles\.folderHint/, "no hint line may render in the folder panel")
  assert.doesNotMatch(panel, /dropHint/, "the dropped-files hint must not be stacked in the panel")
  assert.doesNotMatch(panel, /authorizationNote/, "the verbose authorization note must stay gone")
  assert.doesNotMatch(panel, /sessionFolder/, "the redundant folder-type label on the title must stay gone")
  assert.match(panel, /workspace-authorized-heading/, "the authorized-folder heading stays visible as the permission cue")
  assert.match(panel, /workspace-authorized-path/, "authorized paths stay visible")
  const styles = readFileSync(new URL("../renderer/src/styles.css", import.meta.url), "utf8")
  const block = styles.slice(styles.indexOf(".workspace-authorized {"), styles.indexOf(".workspace-authorized-remove"))
  assert.match(block, /color: hsl\(var\(--primary\)\)/, "the permission cue uses the theme accent color")
  assert.match(block, /hsl\(var\(--primary\) \/ /, "the authorized folders are tinted with the accent color")
  for (const locale of ["zh-CN.json", "en-US.json"]) {
    const source = readFileSync(new URL(`../shared/locales/${locale}`, import.meta.url), "utf8")
    assert.doesNotMatch(source, /"folderHint"|"authorizationNote"/, `${locale} must not keep the retired hint strings`)
  }
})

// The sandbox mode and granted capabilities are permissions too: they should
// read as the same accent-colored state in both the collapsed bar and the
// expanded folder panel, instead of fading into neutral helper text.
test("agent mode and granted capabilities share the folder permission accent", () => {
  const styles = readFileSync(new URL("../renderer/src/styles.css", import.meta.url), "utf8")
  const capabilityRule = styles.match(/\.workspace-capabilities > small \{[^}]*\}/)?.[0] ?? ""
  assert.match(capabilityRule, /color: hsl\(var\(--primary\)\)/, "capability chips use the accent color")
  assert.match(capabilityRule, /background: hsl\(var\(--primary\) \/ /, "capability chips are accent-tinted")
  const badgeRule = styles.match(/button\.workspace-agent-badge \{[^}]*\}/)?.[0] ?? ""
  assert.match(badgeRule, /color: hsl\(var\(--primary\)\)/, "the sandbox mode badge uses the accent color")
  assert.match(badgeRule, /background: hsl\(var\(--primary\) \/ /, "the sandbox mode badge is accent-tinted")
  for (const component of ["WorkspaceBar.tsx", "WorkspaceFilesPanel.tsx"]) {
    const source = readFileSync(new URL(`../renderer/src/${component}`, import.meta.url), "utf8")
    assert.match(source, /workspace-agent-badge/, `${component} marks its agent mode badge`)
    assert.match(source, /workspace-capabilities/, `${component} renders the granted capability chips`)
  }
})

// The managed workspace is a private per-conversation scratch directory. It
// must never appear as a user-authorized folder, especially after the last
// linked folder is revoked. External roots chosen by the user still count.
test("managed workspace root is not presented as an authorized folder", () => {
  for (const component of ["WorkspaceBar.tsx", "WorkspaceFilesPanel.tsx"]) {
    const source = readFileSync(new URL(`../renderer/src/${component}`, import.meta.url), "utf8")
    assert.doesNotMatch(source, /linkedFolders\?\.length \? workspace\.linkedFolders : \[workspace\.rootPath\]/, `${component} must not fall back to the private root for managed workspaces`)
    assert.match(source, /workspace\.kind === 'external' \? \[workspace\.rootPath\]/, `${component} only lists the root for user-chosen external workspaces`)
    assert.match(source, /workspaceFiles\.noLinkedFolders/, `${component} shows an empty state when nothing is authorized`)
  }
  const zh = readFileSync(new URL("../shared/locales/zh-CN.json", import.meta.url), "utf8")
  assert.match(zh, /"noLinkedFolders": "[^"]*尚未授权文件夹/)
})

// The run history is secondary: the 18 newest runs stay available in a short
// scrollable viewport with a visible thin scrollbar, without pushing the
// heatmap out of view.
test("run history shows 18 compact rows in its own scrollable viewport", () => {
  const styles = readFileSync(new URL("../renderer/src/styles.css", import.meta.url), "utf8")
  const panel = styles.match(/\.agent-runs-panel \{[^}]*\}/)?.[0] ?? ""
  assert.match(panel, /flex: 0 0 auto/, "the run history must not grow with its content")
  const list = styles.match(/\.agent-runs-list \{[^}]*\}/)?.[0] ?? ""
  assert.match(list, /max-height:\s*120px/, "the list has a short viewport")
  assert.match(list, /overflow-y:\s*auto/, "older runs stay reachable by scrolling")
  assert.match(list, /scrollbar-width:\s*thin/, "the scrollbar stays slim and visible")
  assert.match(styles, /\.agent-runs-list::-webkit-scrollbar-thumb/, "the scrollbar thumb is styled")
  const app = readFileSync(new URL("../renderer/src/App.tsx", import.meta.url), "utf8")
  assert.match(app, /agentRuns\.runs\.slice\(0, 18\)\.map/, "the 18 newest runs render")
  assert.match(app, /activeSettingsTab === 'analytics' && \(\s*<UsageAnalyticsPanel/)
  assert.match(app, /activeSettingsTab === 'analytics' && agentRuns/)
})

// The activity card spans the whole drawer and the cells scale with it. Run
// rows are plain lines, and the title is a single line with no scope paragraph.
test("usage card fills the drawer while run history renders as compact lines", () => {
  const styles = readFileSync(new URL("../renderer/src/styles.css", import.meta.url), "utf8")
  const usageCard = styles.match(/\.usage-activity-card \{[^}]*\}/)?.[0] ?? ""
  assert.match(usageCard, /width: 100%/, "the activity card uses the full drawer width")
  assert.doesNotMatch(usageCard, /fit-content/, "no shrunken card with dead space on the right")
  const row = styles.match(/\.agent-run-row \{[^}]*\}/)?.[0] ?? ""
  assert.match(row, /border: 0/, "run records are not separate cards")
  assert.match(row, /align-items: center/, "each record is a single aligned line")
  const main = styles.match(/\.agent-run-main \{[^}]*\}/)?.[0] ?? ""
  assert.doesNotMatch(main, /flex-direction: column/, "model and time stay on one line")
  const analytics = readFileSync(new URL("../renderer/src/UsageAnalytics.tsx", import.meta.url), "utf8")
  assert.doesNotMatch(analytics, /analytics\.localScope/, "the title no longer carries a long paragraph")
  assert.match(analytics, /<strong>\{t\('analytics\.title'\)\}<\/strong>/, "the title stays as a single line")
  assert.doesNotMatch(styles, /\.analytics-scope-note p/, "no scope paragraph style remains")
})
