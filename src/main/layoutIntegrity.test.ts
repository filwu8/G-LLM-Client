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

const rawStylesheet = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8')
const stylesheet = withoutMediaQueries(rawStylesheet)

function ruleBody(selector: string): string {
  // Anchor on the full selector line: an unanchored search for
  // `.quick-message-bubble` would match the body of
  // `.quick-message:has(...) .quick-message-bubble` instead.
  const pattern = new RegExp(`^\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm')
  const match = stylesheet.match(pattern)
  assert.ok(match, `${selector} must be declared in styles.css`)
  return match[1]
}

// The usage summary is the first thing in the analytics tab and must stay
// readable at every window size. Its children default to flex-shrink: 1, so a
// tall heatmap (the day view) used to compress the metric grid instead of
// scrolling the panel; overflow:hidden then clipped the numbers mid-glyph.
test('the analytics summary never shrinks when the panel runs out of room', () => {
  assert.match(
    ruleBody('.analytics-settings-panel > *'),
    /flex:\s*0\s+0\s+auto/,
    'a shrinkable metric grid is clipped by its own overflow:hidden before the panel can scroll'
  )
})

// The run history used to share the analytics tab, where it competed with the
// heatmap for height and got hidden on short windows. It now owns a tab, so it
// must never be display:none and the analytics panel keeps a single scrollbar.
const appSource = readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8')

test('the run history is a standalone settings tab instead of a hidden section', () => {
  assert.match(
    appSource,
    /type SettingsTab =[^\n]*'agentRuns'/,
    'SettingsTab must include the standalone agentRuns tab'
  )
  assert.match(
    appSource,
    /const settingsTabs: SettingsTab\[\] = \[[^\]]*'agentRuns'/,
    'agentRuns must appear in the settings tab list'
  )
  assert.match(
    appSource,
    /activeSettingsTab === 'agentRuns' && \(/,
    'the run history must render only on its own tab'
  )
  assert.doesNotMatch(
    rawStylesheet,
    /\.agent-runs-panel\s*\{[^}]*display:\s*none/,
    'a standalone tab must never be hidden by CSS'
  )
})

test('the chat panel clamps its column so long content cannot widen it', () => {
  const body = ruleBody('.chat-panel')
  assert.match(
    body,
    /grid-template-columns:\s*minmax\(\s*0\s*,\s*1fr\s*\)/,
    'an auto column sizes to its widest item, which lets one long line push the composer controls off screen'
  )
})

// The quick (menu-bar) window has a fixed 760px width and shares the same
// renderer stylesheet. A single long JSON line from a long-running agent run
// widened .quick-shell's auto column to ~7000px; focus/scrollIntoView then
// scrolled the overflow:hidden shell horizontally, shifting the titlebar,
// messages and composer left behind the window edge. Clamping the column keeps
// the overflow inside the code block, and clip also forbids hidden scrolling.
test('the quick window clamps its column and forbids hidden horizontal scrolling', () => {
  const shell = ruleBody('.quick-shell')
  assert.match(
    shell,
    /grid-template-columns:\s*minmax\(\s*0\s*,\s*1fr\s*\)/,
    'an auto column lets one long line widen the whole quick panel past its fixed 760px window'
  )
  assert.match(
    shell,
    /overflow:\s*clip\b/,
    'overflow:hidden is still programmatically scrollable, so focus/scrollIntoView can slide the panel off the left edge'
  )
  assert.match(ruleBody('.quick-message-viewport'), /min-width:\s*0/, 'the viewport is a grid item and must be able to shrink')
  assert.match(ruleBody('.quick-composer'), /min-width:\s*0/, 'the composer is a grid item and must be able to shrink')
  assert.match(ruleBody('.quick-message-bubble'), /overflow-wrap:\s*anywhere/, 'long unbroken tokens must wrap inside the bubble')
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

// A retrying run fills the log with identical rows and looks frozen. The label
// uses the shared shimmering-text treatment: a soft highlight travels *inside*
// the glyphs, so the row reads as active without a spinning wheel. Every working
// state shares one implementation — if it ever forks, the look drifts apart.
test('the model retry notice uses the shared shimmering-text treatment', () => {
  const notice = readFileSync(new URL('../renderer/src/ModelRetryNotice.tsx', import.meta.url), 'utf8')
  assert.match(notice, /<ShimmeringText\b/, 'the retry label must render the shared component, not a bespoke class')
  const shimmer = ruleBody('.text-shimmer')
  assert.match(shimmer, /animation:\s*text-shimmer/)
  assert.match(shimmer, /background-clip:\s*text/, 'the highlight must travel inside the glyphs')
  assert.match(shimmer, /-webkit-text-fill-color:\s*transparent/)
})

// The shimmer is the single source of truth for every "still working" label.
// It must be a low-saturation grey with a soft light band sliding across the
// glyphs, seamless at the loop boundary, slow, and theme-aware. A repainted
// background-position on text is acceptable here (unlike a large transparent
// window surface): the band is narrow and the glyph layer is tiny.
test('the shared shimmer is a seamless, slow, theme-aware glyph highlight', () => {
  const shimmer = ruleBody('.text-shimmer')
  assert.match(shimmer, /background-clip:\s*text/, 'the highlight must live inside the glyphs')
  assert.match(shimmer, /-webkit-text-fill-color:\s*transparent/)
  assert.match(shimmer, /background-image:[^;]*var\(--muted-foreground\)/, 'the base must be a low-saturation grey')
  assert.match(shimmer, /linear-gradient/, 'the highlight is a soft gradient, not a hard colour flip')
  assert.match(shimmer, /animation:\s*text-shimmer\s+3s\s+linear\s+infinite/, 'slow and even so it never reads as a blink')

  const raw = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const keyframes = raw.slice(raw.indexOf('@keyframes text-shimmer'), raw.indexOf('@keyframes text-shimmer') + 240)
  assert.match(keyframes, /background-position:\s*100%/, 'the sweep must stay inside the safe 0%-100% range')
  assert.match(keyframes, /background-position:\s*0%/, 'so the highlight band never slides off the label')

  const from = raw.indexOf('.text-shimmer')
  const window = raw.slice(from, from + 2600)
  assert.ok(window.includes('prefers-reduced-motion: reduce'), 'the shimmer needs a reduced-motion override')
  assert.match(window, /\.text-shimmer\s*\{[^}]*animation:\s*none/, 'reduced motion must stop the shimmer and leave static text')
})

// The glyphs get their colour from a background painted wider than the text and
// slid by background-position. CSS positions that band by百分比: position p%
// puts the band's p% point over the container's p% point, so its left edge sits
// at (1 - width) * p of the container width. With background-size 240% the band
// only covers the whole label while p is between 0% and 100%. Sweeping 120% to
// -120% (an earlier attempt to make the band enter/exit fully) parks the band
// clear of the text at the ends: text-fill is transparent, so the label vanishes
// for a beat and pops back on the next loop. Keep the whole sweep inside the
// covered range and land on the flat grey ends so the loop has no seam.
test('the shimmer band keeps the glyphs covered for the entire sweep', () => {
  const shimmer = ruleBody('.text-shimmer')
  const widthPercent = Number(shimmer.match(/background-size:\s*(\d+)%/)?.[1])
  assert.ok(widthPercent > 100, 'the band must be wider than the text for a sweep to happen')

  const raw = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const from = raw.indexOf('@keyframes text-shimmer')
  const keyframes = raw.slice(from, from + 240)
  const positions = Array.from(keyframes.matchAll(/background-position:\s*(-?\d+)%/g), (m) => Number(m[1]))
  assert.equal(positions.length, 2, 'the sweep needs a start and an end position')
  const width = widthPercent / 100

  // CSS background-position: p% aligns the band's p% point with the box's p%
  // point, so left edge = (1 - width) * p (box normalised to 1).
  const coverAt = (p: number): number => {
    const left = (1 - width) * (p / 100)
    const right = left + width
    return Math.max(0, Math.min(right, 1) - Math.max(left, 0))
  }
  for (const p of positions) {
    assert.ok(
      coverAt(p) >= 0.999,
      `at background-position ${p}% the band covers only ${(coverAt(p) * 100).toFixed(0)}% of the label — transparent glyphs would vanish`
    )
  }
  // Sweep 100% -> 0%, so sample the interior too (not just the endpoints).
  for (let p = Math.min(...positions); p <= Math.max(...positions); p += 10) {
    assert.ok(coverAt(p) >= 0.999, `the band leaves the label mid-sweep at ${p}%`)
  }

  // The two loop ends show different slices of the gradient: at 100% the label
  // reads gradient 58.3%-100%, at 0% it reads 0%-41.7%. Both slices must be flat
  // grey, or the bright band jumps from one end of the word to the other when
  // the animation wraps — a visible flicker. The bright band therefore has to
  // stay inside 41.7%-58.3%, the overlap of the two visible slices.
  const mutedStops = Array.from(shimmer.matchAll(/hsl\(var\(--muted-foreground\)\)\s+(\d+)%/g), (m) => Number(m[1]))
  assert.ok(mutedStops.length >= 4, 'the gradient needs flat grey tails on both sides')
  const leftGreyEnd = mutedStops[1]
  const rightGreyStart = mutedStops[mutedStops.length - 2]
  assert.ok(leftGreyEnd >= 41.7, `bright band starts at ${leftGreyEnd}%, inside the slice shown at the loop end`)
  assert.ok(rightGreyStart <= 58.3, `bright band runs to ${rightGreyStart}%, inside the slice shown at the loop start`)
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

// Every working-state text label (agent panel, quick chat, model wait, search
// synthesis) shares the one shimmering-text implementation. The progress *bar*
// is a different surface — a wide translucent area where a repainted
// background-position would flicker the transparent macOS quick window — so it
// deliberately keeps its composited transform sweep.
test('working text shares the shimmer while the progress bar stays composited', () => {
  const thinking = ruleBody('.text-shimmer')
  assert.match(thinking, /animation:\s*text-shimmer/, 'the agent label must use the shared glyph shimmer')
  assert.match(thinking, /background-clip:\s*text/)
  const panel = readFileSync(new URL('../renderer/src/AgentActivityPanel.tsx', import.meta.url), 'utf8')
  assert.match(panel, /<ShimmeringText\b/, 'the agent panel must render the shared component')

  const planBar = ruleBody('.aap-plan.is-running .aap-plan-bar > i::after')
  assert.ok(!planBar.includes('background-position'), 'the plan bar sweep must be composited')
  assert.match(planBar, /animation:\s*aap-bar-sweep/)
  assert.match(stylesheet, /@keyframes aap-bar-sweep\s*\{[^}]*transform:/)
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

// The run history owns a tab with one scrollbar, and its rows are paged so the
// full ledger stays reachable instead of being truncated to the newest 18.
test('run history fills its tab and repaginates when the window changes', () => {
  const styles = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8')
  const panel = withoutMediaQueries(styles)
  const list = panel.match(/\.agent-runs-list \{[^}]*\}/)?.[0] ?? ''
  assert.doesNotMatch(list, /max-height:/, 'a nested height cap would reintroduce a second scrollbar')
  assert.doesNotMatch(list, /overflow-y:/, 'the tab panel already supplies the only scrollbar')
  assert.match(
    panel.match(/\.settings-tab-panel \{[^}]*\}/)?.[0] ?? '',
    /overflow-y:\s*auto/,
    'the standalone tab needs a scrollbar for older runs'
  )
  assert.match(panel, /\.agent-runs-pagination\s*\{[^}]*justify-content:\s*flex-end/, 'page controls sit below the rows')
  assert.match(panel, /\.agent-runs-page-button:disabled\s*\{[^}]*opacity:/, 'unavailable pages are visibly disabled')

  const app = readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8')
  assert.match(
    app,
    /paginateAgentRuns\(agentRuns\.runs, agentRunsPage, agentRunsPageSize\)/,
    'the number of visible rows must follow the measured panel height'
  )
  assert.match(app, /new ResizeObserver\(measure\)/, 'window resizes recompute the page size')
  assert.match(app, /observer\.observe\(panel\)/, 'the tab panel drives the measurement')
  assert.match(app, /Math\.max\(5, Math\.floor\(available \/ rowHeight\)\)/, 'rows fill the available height with a safe minimum')
  assert.match(app, /agentRunPage\.items\.map/, 'the current page renders')
  assert.doesNotMatch(app, /agentRuns\.runs\.slice\(0, 18\)/, 'the ledger must not be truncated to one page')
  assert.match(app, /className="agent-runs-pagination"/, 'page navigation is rendered')
  assert.match(app, /disabled=\{agentRunPage\.page === 0\}/, 'previous page is disabled at the start')
  assert.match(app, /agentRunPage\.page >= agentRunPage\.pageCount - 1/, 'next page stops at the last page')
  assert.match(app, /scrollTo\(\{ top: 0 \}\)/, 'turning a page returns to the top of the list')
  assert.match(app, /activeSettingsTab === 'analytics' && \(\s*<UsageAnalyticsPanel/)

  for (const locale of ['zh-CN', 'en-US']) {
    const text = readFileSync(new URL(`../shared/locales/${locale}.json`, import.meta.url), 'utf8')
    assert.match(text, /"previousPage":/, `${locale} needs a previous-page label`)
    assert.match(text, /"nextPage":/, `${locale} needs a next-page label`)
    assert.match(text, /"pageInfo":[^}]*\{\{page\}\}/, `${locale} needs a page indicator`)
  }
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

// On Windows the native title-bar overlay paints an opaque strip over the
// rightmost system buttons. A border-bottom inside the web title bar is hidden
// there, so the separator must live just below the 44px overlay instead.
test("the Windows title-bar separator reaches the native buttons", () => {
  const styles = readFileSync(new URL("../renderer/src/styles.css", import.meta.url), "utf8")
  const titlebar = styles.match(/\.windows-titlebar \{[^}]*\}/)?.[0] ?? ""
  assert.doesNotMatch(
    titlebar,
    /border-bottom:\s*1px/,
    "a line inside the title bar is covered by the native overlay"
  )
  const separator = styles.match(/\.app-shell\.windows-framed::before \{[^}]*\}/)?.[0] ?? ""
  assert.match(separator, /position:\s*absolute/, "the separator must not join the grid flow")
  assert.match(separator, /top:\s*44px/, "it starts below the native title-bar overlay")
  assert.match(separator, /right:\s*0/, "it reaches the right window edge")
  assert.match(separator, /height:\s*1px/, "it stays a single hairline")
  assert.match(separator, /pointer-events:\s*none/, "it must not steal clicks from the UI")
  assert.match(
    styles,
    /\.theme-gold \.app-shell\.windows-framed::before \{[^}]*gold-metal/,
    "the gold theme keeps its tinted separator all the way across"
  )
})

// The full-width separator above must be the only hairline at y=44. In the
// gold theme the three content panels used to draw their own inset top
// highlight there; stacked on the separator they made the line look uneven
// (thicker/darker over the panels, thinner under the native buttons).
test("the title-bar separator is not doubled by panel top highlights", () => {
  const styles = readFileSync(new URL("../renderer/src/styles.css", import.meta.url), "utf8")
  for (const panel of ["rail", "history", "topbar"]) {
    const block = styles.match(new RegExp(`\\.theme-gold \\.${panel} \\{[^}]*\\}`))?.[0] ?? ""
    assert.doesNotMatch(
      block,
      /inset\s+0\s+1px\s+0/,
      `.theme-gold .${panel} must not paint a second top hairline over the separator`
    )
  }
})

// A window created on a 125% display keeps the native buttons at that physical
// height after being dragged to a differently scaled display, covering the
// web separator at y=44 on the right. The main process must re-apply the
// title-bar overlay when the window crosses displays / scale factors.
test("the title-bar overlay is re-applied when the window changes display", () => {
  const main = readFileSync(new URL("../renderer/../main/index.ts", import.meta.url), "utf8")
  assert.match(
    main,
    /shouldRefreshTitleBarOverlay/,
    "the display-change decision helper must be used by the main process"
  )
  assert.match(
    main,
    /getDisplayMatching\(/,
    "the current display must be resolved to detect a cross-display move"
  )
  assert.match(
    main,
    /applyNativeWindowColors\(/,
    "the overlay must be re-applied so Windows repaints the buttons at the new scale"
  )
  const moveHandler = main.match(/mainWindow\.on\('move', \(\) => \{[\s\S]*?\n  \}\)/)?.[0] ?? ""
  assert.match(
    moveHandler,
    /shouldRefreshTitleBarOverlay|refreshTitleBarOverlay/,
    "the display check must run on window move, not only at startup"
  )
})

test("local engine card clamps its grid columns so long model names cannot widen the drawer", () => {
  for (const selector of [".model-card", ".model-card-table"]) {
    assert.match(ruleBody(selector), /grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  }
  assert.match(ruleBody(".model-card"), /flex:\s*0 0 auto/, "the card must not be compressed to zero height inside flex forms")
  assert.match(
    ruleBody(".model-card-table-head,.model-card-table-row"),
    /grid-template-columns:\s*minmax\(0,[^)]+\)\s+minmax\(0,[^)]+\)\s+minmax\(0,[^)]+\)\s+minmax\(0,[^)]+\)/
  )
  const name = ruleBody(".model-card-name strong")
  assert.match(name, /min-width:0/)
  assert.match(name, /white-space:normal/)
  assert.match(name, /overflow-wrap:anywhere/)
  assert.doesNotMatch(name, /text-overflow:ellipsis/, "model names must wrap instead of being truncated")
  const iconButton = ruleBody(".model-card-status .subtle-icon")
  assert.match(iconButton, /width:26px/)
  assert.match(iconButton, /height:26px/)
  assert.match(ruleBody(".model-card-status .model-download-icon"), /color:hsl\(var\(--primary\)\)/)
})

test("the sidebar renders delegated conversations as an indented trace with badges", () => {
  const app = readFileSync(new URL("../renderer/src/App.tsx", import.meta.url), "utf8")
  assert.match(app, /groupDelegatedConversations\(conversations\)/, "the sidebar must group child conversations under their parent")
  assert.match(app, /isDelegatedConversation\(conversation\)/, "delegated conversations must carry a visible badge")
  assert.match(app, /conversationActions\.delegatedBy/, "the badge must name the delegating assistant")
  assert.match(app, /selectSidebarConversation\(conversation\)/, "opening a child from the parent trace must switch to its assistant")
  assert.match(ruleBody(".history-item.delegated-nested"), /margin-left:\s*12px/)
  assert.match(ruleBody(".history-item.delegated-nested"), /border-left:\s*2px solid/)
  assert.match(ruleBody(".history-item .history-delegation-count"), /border-radius:\s*999px/)
  for (const locale of ["zh-CN", "en-US"]) {
    const catalog = JSON.parse(readFileSync(new URL(`../shared/locales/${locale}.json`, import.meta.url), "utf8"))
    assert.ok(catalog.conversationActions?.delegatedBy?.includes("{{assistant}}"), `${locale} needs the delegating-assistant label`)
    assert.ok(catalog.conversationActions?.delegations?.includes("{{count}}"), `${locale} needs the delegation count label`)
  }
})
