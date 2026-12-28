/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import { browserAgentOverlayLabels } from '../shared/browserAgentEvents.ts'

export const AGENT_CONTROL_BINDING = '__gllmAgentControl'

export interface OverlayScriptOptions {
  conversationId: string
  language: string
  /** data URI of the existing brand icon; never invent a new logo. */
  brandIcon?: string
  /** CDP target id of this page, used to tell which entry in the control list is this one. */
  pageId?: string
}

/**
 * Source injected into the *controlled* page through CDP. It is deliberately
 * framework-free: it must run on arbitrary third-party pages inside a shadow
 * root that cannot steal clicks or read page data beyond a target rect.
 *
 * Nothing appears until the main process sends a directive produced by a real
 * automation event. Pausing or handing control to the user stops every effect
 * immediately. All visual transitions are driven by the single unified status.
 */
export function browserAgentOverlayScript(options: OverlayScriptOptions): string {
  const labels = JSON.stringify(browserAgentOverlayLabels(options.language))
  const conversationId = JSON.stringify(options.conversationId)
  const binding = JSON.stringify(AGENT_CONTROL_BINDING)
  const brandIcon = JSON.stringify(options.brandIcon ?? '')
  const pageId = JSON.stringify(options.pageId ?? '')

  return `(() => {
  var KEY = '__gllmAgentOverlay';
  var LABELS = ${labels};
  var CONVERSATION_ID = ${conversationId};
  var BINDING = ${binding};
  var BRAND_ICON = ${brandIcon};
  var PAGE_ID = ${pageId};
  var existing = globalThis[KEY];
  if (existing) { return; }

  var host = document.createElement('div');
  host.className = 'gllm-agent-ui';
  var shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<style>' + [
':host{position:fixed;inset:0;z-index:2147483000;pointer-events:none;contain:layout style;--g-gold:#e8bd63;--g-gold-soft:#f7dfa8;--g-glow:#8b7cff;--g-ink:#f7f4ed;--g-panel:rgba(28,25,20,.42);--g-panel-border:rgba(232,189,99,.42);--g-text:rgba(255,252,244,.94);--g-muted:rgba(255,250,236,.68);--g-shadow:0 14px 42px rgba(0,0,0,.26);--g-warn:#d68a7a}',
':host(.gllm-light){--g-ink:#221d13;--g-panel:rgba(255,253,247,.5);--g-panel-border:rgba(142,102,25,.38);--g-text:#1f1a12;--g-muted:rgba(52,44,28,.82);--g-shadow:0 12px 36px rgba(40,30,10,.14)}',
':host *{box-sizing:border-box}',
'.gllm-stage{position:absolute;inset:0;pointer-events:none;font-family:Inter,"Microsoft YaHei","PingFang SC",system-ui,sans-serif}',
'.gllm-edge{position:absolute;inset:0;box-shadow:inset 0 0 0 1px rgba(232,189,99,.28),inset 0 0 30px rgba(232,189,99,.09);opacity:0;transition:opacity .45s ease}',
':host([data-active="1"]) .gllm-edge{opacity:1;animation:gllm-breathe 3.8s ease-in-out infinite}',
'.gllm-edge-top{position:absolute;top:0;left:0;right:0;height:3px;background-size:220% 100%;background-image:linear-gradient(90deg,rgba(232,189,99,.35),rgba(232,189,99,.8) 22%,#ffe6a8 48%,rgba(232,189,99,.8) 74%,rgba(232,189,99,.35));animation:gllm-flow-x 6s linear infinite}',
'.gllm-edge-bottom{position:absolute;bottom:0;left:0;right:0;height:3px;background-size:220% 100%;background-image:linear-gradient(90deg,rgba(232,189,99,.35),rgba(232,189,99,.8) 22%,#ffe6a8 48%,rgba(232,189,99,.8) 74%,rgba(232,189,99,.35));animation:gllm-flow-x 6s linear infinite reverse}',
'.gllm-edge-left{position:absolute;top:0;bottom:0;left:0;width:3px;background-size:100% 220%;background-image:linear-gradient(180deg,rgba(232,189,99,.35),rgba(232,189,99,.8) 22%,#ffe6a8 48%,rgba(232,189,99,.8) 74%,rgba(232,189,99,.35));animation:gllm-flow-y 7s linear infinite}',
'.gllm-edge-right{position:absolute;top:0;bottom:0;right:0;width:3px;background-size:100% 220%;background-image:linear-gradient(180deg,rgba(232,189,99,.35),rgba(232,189,99,.8) 22%,#ffe6a8 48%,rgba(232,189,99,.8) 74%,rgba(232,189,99,.35));animation:gllm-flow-y 7s linear infinite reverse}',
'@keyframes gllm-flow-x{0%{background-position:0% 0}100%{background-position:220% 0}}',
'@keyframes gllm-flow-y{0%{background-position:0 0%}100%{background-position:0 220%}}',
'@keyframes gllm-breathe{0%,100%{opacity:.78}50%{opacity:1}}',
':host([data-status="paused"]) .gllm-edge,:host([data-status="human_control"]) .gllm-edge{animation:none;opacity:.22}',
':host([data-status="paused"]) .gllm-edge-top,:host([data-status="paused"]) .gllm-edge-bottom,:host([data-status="paused"]) .gllm-edge-left,:host([data-status="paused"]) .gllm-edge-right,:host([data-status="human_control"]) .gllm-edge-top,:host([data-status="human_control"]) .gllm-edge-bottom,:host([data-status="human_control"]) .gllm-edge-left,:host([data-status="human_control"]) .gllm-edge-right{animation:none}',
':host([data-status="completed"]) .gllm-edge{animation:gllm-finish .9s ease-out forwards}',
'@keyframes gllm-finish{0%{opacity:1}100%{opacity:0}}',
':host([data-status="error"]) .gllm-edge{box-shadow:inset 0 0 0 1px rgba(214,122,102,.34),inset 0 0 24px rgba(214,122,102,.1);animation:none;opacity:.85}',
':host([data-status="error"]) .gllm-edge-top,:host([data-status="error"]) .gllm-edge-bottom,:host([data-status="error"]) .gllm-edge-left,:host([data-status="error"]) .gllm-edge-right{background-image:linear-gradient(90deg,rgba(214,122,102,.3),var(--g-warn) 50%,rgba(214,122,102,.3));animation:none}',
':host([data-away="1"]) .gllm-edge{opacity:0;animation:none}',
':host([data-away="1"]) .gllm-state{color:var(--g-muted)}',
'.gllm-progress{position:absolute;top:0;left:0;right:0;height:2px;overflow:hidden;opacity:0;transition:opacity .25s ease}',
'.gllm-progress i{display:block;height:100%;width:36%;background:linear-gradient(90deg,transparent,var(--g-gold),var(--g-glow),transparent);transform:translateX(-100%)}',
':host([data-page="1"]) .gllm-progress{opacity:1}',
':host([data-page="1"]) .gllm-progress i{animation:gllm-sweep 1.1s ease-in-out infinite}',
'@keyframes gllm-sweep{to{transform:translateX(320%)}}',
'.gllm-highlight{position:absolute;border:1px solid rgba(232,189,99,.9);border-radius:8px;box-shadow:0 0 0 4px rgba(232,189,99,.11),0 0 22px rgba(139,124,255,.22),inset 0 0 18px rgba(232,189,99,.06);opacity:0;transform:scale(.985);transition:opacity .22s ease,transform .22s ease,left .12s linear,top .12s linear,width .12s linear,height .12s linear}',
'.gllm-highlight[data-on="1"]{opacity:1;transform:scale(1);animation:gllm-halo 2.2s ease-in-out infinite}',
'@keyframes gllm-halo{0%,100%{box-shadow:0 0 0 4px rgba(232,189,99,.08),0 0 18px rgba(139,124,255,.16)}50%{box-shadow:0 0 0 7px rgba(232,189,99,.15),0 0 30px rgba(139,124,255,.3)}}',
'.gllm-cursor{position:absolute;left:0;top:0;width:32px;height:32px;transform:translate3d(-100px,-100px,0);opacity:0;transition:opacity .22s ease;will-change:transform}',
'.gllm-cursor[data-on="1"]{opacity:1}',
'.gllm-cursor-icon{position:relative;z-index:2;display:block;width:24px;height:24px;margin:2px 0 0 2px;border-radius:50%;object-fit:contain;filter:drop-shadow(0 0 6px rgba(232,189,99,.6)) drop-shadow(0 0 12px rgba(139,124,255,.45))}',
'.gllm-cursor-halo{position:absolute;left:-10px;top:-10px;width:52px;height:52px;border-radius:50%;background:radial-gradient(circle,rgba(232,189,99,.22),rgba(139,124,255,.12) 46%,transparent 70%);opacity:.6;transform:scale(.9);transition:transform .3s ease,opacity .3s ease}',
'.gllm-cursor[data-moving="1"] .gllm-cursor-halo{transform:scale(1.22);opacity:1}',
'.gllm-cursor[data-down="1"] .gllm-cursor-halo{transform:scale(.72);opacity:.9}',
'.gllm-cursor[data-hover="1"] .gllm-cursor-halo{transform:scale(1.34);opacity:1;box-shadow:0 0 0 1px rgba(232,189,99,.45) inset}',
'.gllm-cursor-orbit{position:absolute;left:-13px;top:-13px;width:58px;height:58px;border-radius:50%;border:1px dashed rgba(232,189,99,.45);opacity:0;transition:opacity .3s ease}',
':host([data-status="thinking"]) .gllm-cursor-orbit{opacity:.85;animation:gllm-orbit 2.6s linear infinite}',
'@keyframes gllm-orbit{to{transform:rotate(360deg)}}',
'.gllm-trail{position:absolute;inset:0;pointer-events:none}',
'.gllm-trail-dot{position:absolute;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:radial-gradient(circle,rgba(255,230,168,.7),rgba(139,124,255,.32));opacity:.34;transition:opacity .24s ease;filter:blur(.4px)}',
'.gllm-ripple{position:absolute;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:1.5px solid rgba(232,189,99,.85);box-shadow:0 0 16px rgba(139,124,255,.45);animation:gllm-ripple .72s cubic-bezier(.2,.7,.3,1) forwards}',
'.gllm-ripple:after{content:"";position:absolute;inset:3px;border-radius:50%;background:rgba(232,189,99,.34)}',
'@keyframes gllm-ripple{from{transform:scale(.4);opacity:1}to{transform:scale(3.6);opacity:0}}',
'.gllm-input{position:absolute;min-width:96px;max-width:220px;padding:6px 10px;border-radius:8px;border:1px solid var(--g-panel-border);background:var(--g-panel);color:var(--g-text);font-size:11px;line-height:1.3;letter-spacing:.01em;box-shadow:var(--g-shadow);opacity:0;transform:translateY(4px);transition:opacity .2s ease,transform .2s ease;backdrop-filter:blur(14px)}',
'.gllm-input[data-on="1"]{opacity:1;transform:translateY(0)}',
'.gllm-input i{position:absolute;left:0;bottom:-2px;height:2px;width:34%;background:linear-gradient(90deg,var(--g-gold),var(--g-glow));border-radius:2px;animation:gllm-caret 1.1s ease-in-out infinite}',
'@keyframes gllm-caret{0%{transform:translateX(0)}100%{transform:translateX(190%)}}',
'.gllm-card{position:absolute;top:12px;right:12px;width:auto;max-width:340px;padding:6px 10px;border-radius:999px;border:1px solid var(--g-panel-border);background:var(--g-panel);color:var(--g-text);box-shadow:var(--g-shadow),inset 0 1px 0 rgba(255,255,255,.14);-webkit-backdrop-filter:blur(22px) saturate(150%);backdrop-filter:blur(22px) saturate(150%);pointer-events:auto;opacity:0;transform:translateY(-6px) scale(.98);transition:opacity .3s ease,transform .3s cubic-bezier(.2,.8,.2,1),width .26s ease,padding .26s ease,border-radius .12s ease;font-size:12px;touch-action:none}',
'.gllm-card[data-on="1"]{opacity:1;transform:translateY(0) scale(1)}',
'.gllm-card:hover,.gllm-card[data-open="1"]{width:340px;padding:11px 13px;border-radius:14px}',
'.gllm-card.gllm-dragging{transition:none;cursor:grabbing}',
'.gllm-head{display:flex;align-items:center;gap:8px;cursor:grab;user-select:none}',
'.gllm-brand{width:20px;height:20px;flex:none;border-radius:6px;object-fit:cover;border:1px solid var(--g-panel-border);background:#0d1120}',
'.gllm-head strong{font-size:12px;font-weight:600;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'.gllm-state{margin-left:auto;padding:3px 7px;border-radius:999px;border:1px solid var(--g-panel-border);font-size:10px;color:var(--g-gold-soft);white-space:nowrap}',
':host(.gllm-light) .gllm-state{color:#8a6416}',
'.gllm-toggle{width:20px;height:20px;flex:none;padding:0;border:0;border-radius:6px;background:transparent;color:var(--g-muted);font-size:12px;line-height:1;cursor:pointer;opacity:0;transition:opacity .2s ease,background .18s ease}',
'.gllm-card:hover .gllm-toggle,.gllm-card[data-open="1"] .gllm-toggle{opacity:1}',
'.gllm-toggle:hover{background:rgba(232,189,99,.14);color:var(--g-text)}',
'.gllm-details{display:flex;flex-direction:column;max-height:0;opacity:0;overflow:hidden;pointer-events:none;transition:max-height .28s ease,opacity .2s ease,margin-top .28s ease}',
'.gllm-card:hover .gllm-details,.gllm-card[data-open="1"] .gllm-details{max-height:min(72vh,640px);opacity:1;pointer-events:auto;margin-top:9px;overflow-y:auto;overscroll-behavior:contain}',
'.gllm-task{margin-top:8px;color:var(--g-muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'.gllm-action{display:flex;align-items:center;gap:7px;margin-top:6px;font-size:12px;font-weight:500}',
'.gllm-spinner{width:12px;height:12px;flex:none;border-radius:50%;border:1.5px solid rgba(232,189,99,.28);border-top-color:var(--g-gold);animation:gllm-spin .8s linear infinite}',
'@keyframes gllm-spin{to{transform:rotate(360deg)}}',
'.gllm-step{margin-top:8px;display:flex;align-items:center;gap:8px;font-size:10px;color:var(--g-muted)}',
'.gllm-step-bar{flex:1;height:3px;border-radius:3px;background:rgba(232,189,99,.16);overflow:hidden}',
'.gllm-step-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--g-gold),var(--g-glow));border-radius:3px;transition:width .3s ease}',
'.gllm-approval{margin-top:9px;padding:9px 10px;border-radius:10px;border:1px solid rgba(232,189,99,.4);background:rgba(232,189,99,.08)}',
'.gllm-approval strong{display:block;font-size:11px;color:var(--g-gold-soft)}',
':host(.gllm-light) .gllm-approval strong{color:#8a6416}',
'.gllm-approval p{margin:5px 0 0;font-size:11px;line-height:1.4;color:var(--g-text);overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}',
'.gllm-pages{margin-top:9px;border-top:1px solid rgba(232,189,99,.13);padding-top:8px}',
'.gllm-pages[hidden]{display:none}',
'.gllm-pages-head{display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--g-muted)}',
'.gllm-pages-list{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:120px;overflow:auto}',
'.gllm-pages-list li{display:flex;align-items:center;gap:6px;min-width:0;padding:4px 6px;border-radius:7px;border:1px solid transparent;font-size:10.5px;line-height:1.3;color:var(--g-muted)}',
'.gllm-pages-list li[data-active="1"]{border-color:var(--g-panel-border);background:rgba(232,189,99,.1);color:var(--g-text)}',
'.gllm-page-dot{width:5px;height:5px;flex:none;border-radius:50%;background:var(--g-muted)}',
'.gllm-pages-list li[data-active="1"] .gllm-page-dot{background:var(--g-gold);box-shadow:0 0 6px var(--g-gold)}',
'.gllm-page-name{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
'.gllm-page-tag{flex:none;padding:1px 5px;border-radius:999px;border:1px solid var(--g-panel-border);font-size:9px;color:var(--g-gold-soft);white-space:nowrap}',
':host(.gllm-light) .gllm-page-tag{color:#8a6416}',
'.gllm-trail-box{margin-top:9px;border-top:1px solid rgba(232,189,99,.13);padding-top:8px}',
'.gllm-trail-head{display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--g-muted);cursor:pointer;user-select:none}',
'.gllm-trail-list{list-style:none;margin:7px 0 0;padding:0;max-height:110px;overflow:auto}',
'.gllm-trail-list[hidden]{display:none}',
'.gllm-trail-list li{display:flex;align-items:flex-start;gap:7px;padding:3px 0;font-size:10.5px;line-height:1.35;color:var(--g-muted)}',
'.gllm-trail-list li[data-status="running"]{color:var(--g-text)}',
'.gllm-trail-list li[data-status="failed"]{color:var(--g-warn)}',
'.gllm-log-dot{width:6px;height:6px;flex:none;margin:4px 0 0;border-radius:50%;background:var(--g-muted);opacity:.65;filter:none}',
'.gllm-trail-list li[data-status="running"] .gllm-log-dot{background:var(--g-gold);opacity:1;animation:gllm-pulse 1.4s ease-in-out infinite}',
'.gllm-trail-list li[data-status="completed"] .gllm-log-dot{background:var(--g-gold);opacity:.8}',
'.gllm-trail-list li[data-status="failed"] .gllm-log-dot{background:var(--g-warn);opacity:1}',
'@keyframes gllm-pulse{0%,100%{box-shadow:0 0 0 0 rgba(232,189,99,.45)}50%{box-shadow:0 0 0 4px rgba(232,189,99,0)}}',
'.gllm-trail-list li span{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
'.gllm-controls{position:sticky;bottom:0;z-index:2;display:flex;gap:6px;margin-top:11px;padding:10px 0 2px;border-top:1px solid rgba(232,189,99,.13);background:transparent;flex-wrap:wrap}',
'.gllm-controls button{flex:1 1 calc(50% - 3px);min-width:0;min-height:30px;padding:7px 8px;border-radius:8px;border:1px solid var(--g-panel-border);background:rgba(232,189,99,.08);color:var(--g-text);font:inherit;font-size:11px;line-height:1.25;text-align:center;cursor:pointer;transition:background .18s ease,border-color .18s ease,transform .18s ease;white-space:normal}',
'.gllm-controls button:hover:not(:disabled){background:rgba(232,189,99,.18);border-color:rgba(232,189,99,.5)}',
'.gllm-controls button:active:not(:disabled){transform:translateY(1px)}',
'.gllm-controls button:disabled{opacity:.45;cursor:default}',
'.gllm-controls button[data-primary="1"]{background:linear-gradient(140deg,rgba(232,189,99,.9),rgba(212,163,68,.82));border-color:transparent;color:#241b08;font-weight:600}',
'.gllm-controls button[hidden]{display:none}',
'.gllm-hint{margin-top:8px;min-height:13px;color:var(--g-muted);font-size:10px;line-height:1.35}',
':host([data-mode="paused"]) .gllm-orb,:host([data-mode="user"]) .gllm-orb{background:var(--g-muted);box-shadow:none}',
':host([data-mode="paused"]) .gllm-state,:host([data-mode="user"]) .gllm-state{color:var(--g-muted)}',
':host([data-mode="paused"]) .gllm-spinner,:host([data-mode="user"]) .gllm-spinner{animation-play-state:paused}',
'@media (prefers-reduced-motion:reduce){:host *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}'
].join('') + '</style><div class="gllm-stage">' +
  '<div class="gllm-edge"><i class="gllm-edge-top"></i><i class="gllm-edge-right"></i><i class="gllm-edge-bottom"></i><i class="gllm-edge-left"></i></div><div class="gllm-progress"><i></i></div>' +
  '<div class="gllm-highlight"></div><div class="gllm-input"><span></span><i></i></div>' +
  '<div class="gllm-trail"></div>' +
  '<div class="gllm-cursor"><span class="gllm-cursor-halo"></span><span class="gllm-cursor-orbit"></span>' +
  (BRAND_ICON ? '<img class="gllm-cursor-icon" alt="" src="' + BRAND_ICON + '">' : '<svg class="gllm-cursor-icon" viewBox="0 0 24 24"><path d="M4.2 2.4 19.4 12.1l-6.9 1.1 3.4 6.6-2.9 1.5-3.4-6.6-4.6 4.9z" fill="#e8bd63" stroke="#fff8e6" stroke-width=".7"/></svg>') +
  '</div>' +
  '<div class="gllm-ripples"></div>' +
  '<aside class="gllm-card" role="status" data-open="1"><div class="gllm-head">' +
  (BRAND_ICON ? '<img class="gllm-brand" alt="" src="' + BRAND_ICON + '">' : '<span class="gllm-brand"></span>') +
  '<strong>' + LABELS.brand + '</strong><span class="gllm-state"></span><button type="button" class="gllm-toggle" aria-label="' + LABELS.toggleDetails + '">▾</button></div>' +
  '<div class="gllm-details"><div class="gllm-task"></div><div class="gllm-action"><span class="gllm-spinner"></span><span class="gllm-action-text"></span></div>' +
  '<div class="gllm-step" hidden><span class="gllm-step-text"></span><span class="gllm-step-bar"><i></i></span></div>' +
  '<div class="gllm-approval" hidden><strong>' + LABELS.approvalTitle + '</strong><p></p></div>' +
  '<div class="gllm-pages" hidden><div class="gllm-pages-head"><span>' + LABELS.pagesTitle + '</span><span class="gllm-pages-count"></span></div><ul class="gllm-pages-list"></ul></div>' +
  '<div class="gllm-trail-box"><div class="gllm-trail-head"><span>' + LABELS.trail + '</span><span class="gllm-trail-count"></span></div><ul class="gllm-trail-list"></ul></div>' +
  '<div class="gllm-controls"><button type="button" data-cmd="pause">' + LABELS.pause + '</button>' +
  '<button type="button" data-cmd="resume" data-primary="1" hidden>' + LABELS.resume + '</button>' +
  '<button type="button" data-cmd="takeover">' + LABELS.takeover + '</button>' +
  '<button type="button" data-cmd="return_control" data-primary="1" hidden>' + LABELS.returnControl + '</button>' +
  '<button type="button" data-cmd="stop" hidden>' + LABELS.stop + '</button>' +
  '<button type="button" data-cmd="approve" data-primary="1" hidden>' + LABELS.approve + '</button>' +
  '<button type="button" data-cmd="deny" hidden>' + LABELS.deny + '</button></div>' +
  '<div class="gllm-hint"></div></div></aside></div>';
  (document.body || document.documentElement).appendChild(host);

  var q = function (selector) { return shadow.querySelector(selector); };
  var card = q('.gllm-card');
  var stateEl = q('.gllm-state');
  var taskEl = q('.gllm-task');
  var actionEl = q('.gllm-action-text');
  var stepEl = q('.gllm-step');
  var stepText = q('.gllm-step-text');
  var stepBar = q('.gllm-step-bar i');
  var approvalEl = q('.gllm-approval');
  var approvalText = q('.gllm-approval p');
  var pagesEl = q('.gllm-pages');
  var pagesCount = q('.gllm-pages-count');
  var pagesList = q('.gllm-pages-list');
  var trailHead = q('.gllm-trail-head');
  var trailList = q('.gllm-trail-list');
  var trailCount = q('.gllm-trail-count');
  var hintEl = q('.gllm-hint');
  var toggleEl = q('.gllm-toggle');
  var headEl = q('.gllm-head');
  var cursor = q('.gllm-cursor');
  var highlight = q('.gllm-highlight');
  var inputMark = q('.gllm-input');
  var ripples = q('.gllm-ripples');
  var trailDots = q('.gllm-trail');
  var buttons = Array.prototype.slice.call(shadow.querySelectorAll('.gllm-controls button'));
  var userToggled = false;
  function setOpen(open, manual) {
    if (manual) userToggled = true;
    card.setAttribute('data-open', open ? '1' : '0');
    toggleEl.textContent = open ? '▴' : '▾';
  }
  var controlFn = typeof globalThis[BINDING] === 'function' ? globalThis[BINDING] : null;

  var pos = { x: -100, y: -100 };
  var followEl = null;
  var frame = 0;
  var pageTimer = 0;
  var trailTimer = 0;
  var motionReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var currentMode = 'ai';
  var drag = null;
  var trailOpen = true;
  var lastState = null;

  function applyLabels(labels) {
    if (!labels || typeof labels !== 'object') return;
    LABELS = labels;
    q('.gllm-head strong').textContent = LABELS.brand;
    toggleEl.setAttribute('aria-label', LABELS.toggleDetails);
    q('.gllm-approval strong').textContent = LABELS.approvalTitle;
    q('.gllm-pages-head > span').textContent = LABELS.pagesTitle;
    q('.gllm-trail-head > span').textContent = LABELS.trail;
    var cmdLabels = {
      pause: LABELS.pause, resume: LABELS.resume, takeover: LABELS.takeover,
      return_control: LABELS.returnControl, stop: LABELS.stop,
      approve: LABELS.approve, deny: LABELS.deny
    };
    for (var i = 0; i < buttons.length; i++) {
      var label = cmdLabels[buttons[i].getAttribute('data-cmd')];
      if (label) buttons[i].textContent = label;
    }
    renderedTrailKey = '';
    renderedPagesKey = '';
    if (lastState) setState(lastState);
  }

  function applyTheme() {
    var bg = getComputedStyle(document.body || document.documentElement).backgroundColor || '';
    var parts = bg.match(/[\\d.]+/g);
    var dark = matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    if (parts && parts.length >= 3 && !/rgba\\([^)]*,\\s*0\\)/.test(bg)) {
      var lum = (Number(parts[0]) * .299 + Number(parts[1]) * .587 + Number(parts[2]) * .114) / 255;
      dark = lum < .48;
    }
    host.classList.toggle('gllm-light', !dark);
    host.classList.toggle('gllm-dark', dark);
  }
  applyTheme();
  var scheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  if (scheme && scheme.addEventListener) scheme.addEventListener('change', applyTheme);

  function stopMotion() {
    if (frame) cancelAnimationFrame(frame);
    if (trailTimer) clearTimeout(trailTimer);
    if (pageTimer) clearTimeout(pageTimer);
    frame = 0;
    trailTimer = 0;
    pageTimer = 0;
    cursor.removeAttribute('data-moving');
    cursor.removeAttribute('data-down');
    cursor.removeAttribute('data-hover');
    cursor.removeAttribute('data-on');
    highlight.removeAttribute('data-on');
    inputMark.removeAttribute('data-on');
    ripples.textContent = '';
    trailDots.textContent = '';
    followEl = null;
    host.removeAttribute('data-page');
  }

  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function fadeTrail() {
    if (trailTimer) clearTimeout(trailTimer);
    trailTimer = setTimeout(function () {
      trailDots.textContent = '';
      trailTimer = 0;
    }, 280);
  }

  function paint() {
    cursor.style.transform = 'translate3d(' + Math.round(pos.x) + 'px,' + Math.round(pos.y) + 'px,0)';
  }

  function paintTrail(x, y) {
    if (motionReduced) return;
    var dots = trailDots.children;
    for (var i = dots.length - 1; i > 0; i--) {
      dots[i].style.transform = 'translate3d(' + dots[i - 1].style.left + ',' + dots[i - 1].style.top + ',0)';
      dots[i].style.opacity = String((dots.length - i) * .045);
    }
    if (dots.length) {
      dots[0].style.left = x + 'px';
      dots[0].style.top = y + 'px';
      dots[0].style.opacity = '.34';
    }
  }

  function ensureTrailDots(count) {
    while (trailDots.children.length < count) {
      var dot = document.createElement('div');
      dot.className = 'gllm-trail-dot';
      dot.style.left = pos.x + 'px';
      dot.style.top = pos.y + 'px';
      trailDots.appendChild(dot);
    }
  }

  function moveTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    cursor.setAttribute('data-on', '1');
    if (motionReduced) { pos = { x: x, y: y }; paint(); return; }
    ensureTrailDots(5);
    var from = { x: pos.x, y: pos.y };
    var started = performance.now();
    var duration = Math.min(520, Math.max(180, Math.hypot(x - from.x, y - from.y) * 1.15));
    cursor.setAttribute('data-moving', '1');
    var step = function (now) {
      var t = Math.min(1, (now - started) / duration);
      var k = ease(t);
      pos.x = from.x + (x - from.x) * k;
      pos.y = from.y + (y - from.y) * k;
      paint();
      paintTrail(pos.x, pos.y);
      if (t < 1) frame = requestAnimationFrame(step);
      else { frame = 0; cursor.removeAttribute('data-moving'); fadeTrail(); }
    };
    frame = requestAnimationFrame(step);
  }

  function placeHighlight(rect, ref) {
    followEl = null;
    if (ref) {
      var state = globalThis.__gllmBrowser;
      var found = state && state.refs && state.refs.get(ref);
      if (found && found.element && found.element.isConnected) followEl = found.element;
    }
    var interactive = false;
    if (followEl) interactive = Boolean(followEl.closest('button,a,input,select,textarea,[role="button"],[role="link"]'));
    else if (rect) {
      var node = document.elementFromPoint(rect.x, rect.y);
      interactive = Boolean(node && node.closest('button,a,input,select,textarea,[role="button"],[role="link"]'));
    }
    if (interactive) cursor.setAttribute('data-hover', '1');
    else cursor.removeAttribute('data-hover');
    if (!followEl || !rect) { drawHighlight(rect); return; }
    var r = followEl.getBoundingClientRect();
    drawHighlight({ x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height });
  }

  function drawHighlight(rect) {
    if (!rect) { highlight.removeAttribute('data-on'); return; }
    highlight.style.left = Math.max(0, rect.x - (rect.width || 0) / 2 - 5) + 'px';
    highlight.style.top = Math.max(0, rect.y - (rect.height || 0) / 2 - 5) + 'px';
    highlight.style.width = Math.max(12, (rect.width || 12) + 10) + 'px';
    highlight.style.height = Math.max(12, (rect.height || 12) + 10) + 'px';
    highlight.setAttribute('data-on', '1');
  }

  window.addEventListener('scroll', function () {
    if (followEl && followEl.isConnected) {
      var r = followEl.getBoundingClientRect();
      drawHighlight({ x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height });
    }
  }, true);
  window.addEventListener('resize', applyTheme);

  var renderedTrailKey = '';
  function renderTrail(entries) {
    var items = Array.isArray(entries) ? entries.slice(-12) : [];
    var key = items.map(function (item) {
      return [item.id || '', item.status || '', item.label || '', item.detail || ''].join('|');
    }).join('\\n');
    if (key === renderedTrailKey) return;
    var distanceFromBottom = trailList.scrollHeight - trailList.scrollTop - trailList.clientHeight;
    var stickToBottom = distanceFromBottom <= 12;
    var previousTop = trailList.scrollTop;
    renderedTrailKey = key;
    trailList.textContent = '';
    trailCount.textContent = items.length ? String(items.length) : '';
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var li = document.createElement('li');
      li.setAttribute('data-status', item.status || 'completed');
      var dot = document.createElement('i');
      dot.className = 'gllm-log-dot';
      var text = document.createElement('span');
      text.textContent = item.label + (item.detail ? ' · ' + item.detail : '');
      li.appendChild(dot);
      li.appendChild(text);
      trailList.appendChild(li);
    }
    trailList.scrollTop = stickToBottom ? trailList.scrollHeight : previousTop;
  }

  var renderedPagesKey = '';
  function renderPages(pages) {
    var items = Array.isArray(pages) ? pages : [];
    var key = items.map(function (page) {
      return [page.id || '', page.title || '', page.url || '', page.active ? '1' : '0'].join('|');
    }).join('\\n');
    if (key === renderedPagesKey) return;
    renderedPagesKey = key;
    pagesEl.hidden = items.length === 0;
    pagesCount.textContent = items.length ? String(items.length) : '';
    pagesList.textContent = '';
    for (var i = 0; i < items.length; i++) {
      var page = items[i];
      var isActive = Boolean(page.active);
      var li = document.createElement('li');
      li.setAttribute('data-active', isActive ? '1' : '0');
      li.setAttribute('data-self', page.id === PAGE_ID ? '1' : '0');
      var dot = document.createElement('i');
      dot.className = 'gllm-page-dot';
      var name = document.createElement('span');
      name.className = 'gllm-page-name';
      name.textContent = page.title || page.url || '';
      li.appendChild(dot);
      li.appendChild(name);
      if (isActive) {
        var tag = document.createElement('span');
        tag.className = 'gllm-page-tag';
        tag.textContent = LABELS.currentPage;
        li.appendChild(tag);
      }
      pagesList.appendChild(li);
    }
  }

  function setState(state) {
    if (!state) return;
    lastState = state;
    var status = state.status || (state.mode === 'paused' ? 'paused' : state.mode === 'user' ? 'human_control' : state.phase || 'waiting');
    currentMode = state.mode || 'ai';
    card.setAttribute('data-on', '1');
    // Keep the control bar visible across navigation and completion: the user
    // needs pause / takeover / stop in every phase, not only while AI is moving.
    if (!userToggled) setOpen(true, false);
    host.setAttribute('data-status', status);
    host.setAttribute('data-mode', currentMode);
    host.setAttribute('data-phase', state.phase || 'waiting');
    var pages = Array.isArray(state.pages) ? state.pages : [];
    var thisPageActive = pages.length === 0 || pages.some(function (page) { return page.id === PAGE_ID && page.active; });
    if (thisPageActive) host.removeAttribute('data-away');
    else host.setAttribute('data-away', '1');
    var active = thisPageActive && currentMode === 'ai' && status !== 'paused' && status !== 'human_control' && status !== 'completed';
    if (active) host.setAttribute('data-active', '1');
    else { host.removeAttribute('data-active'); stopMotion(); }

    stateEl.textContent = !thisPageActive ? LABELS.awayPage
      : (LABELS.statuses[status] || LABELS.capsule[status] || LABELS.capsule.active);
    taskEl.textContent = state.task ? LABELS.task + ' · ' + state.task : '';
    actionEl.textContent = !thisPageActive ? LABELS.awayPage
      : currentMode === 'user' || currentMode === 'paused'
        ? (status === 'human_control' ? LABELS.statuses.human_control : LABELS.statuses.paused)
        : (status === 'thinking' ? LABELS.statuses.thinking : (LABELS.actions[state.action] || ''));

    if (state.step && state.step.total > 0) {
      stepEl.hidden = false;
      stepText.textContent = LABELS.step + ' ' + state.step.current + ' / ' + state.step.total + (state.step.title ? ' · ' + state.step.title : '');
      stepBar.style.width = Math.min(100, Math.round(state.step.current / state.step.total * 100)) + '%';
    } else stepEl.hidden = true;

    if (status === 'approval_required' && state.approval) {
      approvalEl.hidden = false;
      approvalText.textContent = state.approval.purpose + (state.approval.preview ? ' · ' + state.approval.preview : '');
    } else approvalEl.hidden = true;

    renderPages(pages);
    renderTrail(state.trail);
    var show = function (name, visible) {
      for (var i = 0; i < buttons.length; i++) {
        if (buttons[i].getAttribute('data-cmd') === name) buttons[i].hidden = !visible;
      }
    };
    show('pause', active && status !== 'approval_required');
    show('resume', currentMode !== 'ai');
    show('takeover', currentMode === 'ai' && status !== 'approval_required');
    show('return_control', currentMode === 'user');
    show('stop', status !== 'human_control' && status !== 'approval_required');
    show('approve', status === 'approval_required');
    show('deny', status === 'approval_required');
    for (var i = 0; i < buttons.length; i++) buttons[i].disabled = false;
    hintEl.textContent = !thisPageActive ? LABELS.awayHint
      : currentMode === 'paused' ? LABELS.pausedHint
        : currentMode === 'user' ? LABELS.userHint
          : (state.detail || '');
  }

  function sendCommand(command) {
    if (!controlFn) { hintEl.textContent = LABELS.disconnected; return; }
    try {
      controlFn(JSON.stringify({ conversationId: CONVERSATION_ID, command: command }));
      hintEl.textContent = LABELS.requestSent;
      for (var i = 0; i < buttons.length; i++) buttons[i].disabled = true;
    } catch (error) {
      hintEl.textContent = LABELS.disconnected;
    }
  }

  toggleEl.addEventListener('click', function (event) {
    event.preventDefault();
    event.stopPropagation();
    setOpen(card.getAttribute('data-open') !== '1', true);
  });
  trailHead.addEventListener('click', function (event) {
    event.preventDefault();
    event.stopPropagation();
    trailOpen = !trailOpen;
    trailList.hidden = !trailOpen;
  });

  headEl.addEventListener('pointerdown', function (event) {
    if (event.target === toggleEl) return;
    var rect = card.getBoundingClientRect();
    drag = { startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false };
  });
  function onPointerMove(event) {
    if (!drag) return;
    var dx = event.clientX - drag.startX;
    var dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    card.classList.add('gllm-dragging');
    card.style.right = 'auto';
    card.style.left = Math.max(0, Math.min(window.innerWidth - 60, drag.left + dx)) + 'px';
    card.style.top = Math.max(0, Math.min(window.innerHeight - 40, drag.top + dy)) + 'px';
  }
  function onPointerUp() {
    if (!drag) return;
    var moved = drag.moved;
    drag = null;
    card.classList.remove('gllm-dragging');
    if (!moved) setOpen(card.getAttribute('data-open') !== '1', true);
  }
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  for (var b = 0; b < buttons.length; b++) {
    (function (button) {
      button.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        sendCommand(button.getAttribute('data-cmd'));
      });
    })(buttons[b]);
  }

  function ripple(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    var node = document.createElement('div');
    node.className = 'gllm-ripple';
    node.style.left = x + 'px';
    node.style.top = y + 'px';
    ripples.appendChild(node);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 760);
  }

  var lastHeartbeat = 0;
  var livenessTimer = null;
  function checkLiveness() {
    if (lastHeartbeat && Date.now() - lastHeartbeat > 6000) {
      api.destroy();
      return;
    }
    livenessTimer = setTimeout(checkLiveness, 2000);
  }

  var api = {
    heartbeat: function () { lastHeartbeat = Date.now(); },
    directive: function (event) {
      if (!event || typeof event !== 'object') return;
      if (event.type === 'state') { setState(event.state); return; }
      if (event.type === 'language') { applyLabels(event.labels); return; }
      if (currentMode !== 'ai' || host.getAttribute('data-away') === '1') return;
      if (event.type === 'move') {
        moveTo(event.x, event.y);
        if (event.rect) placeHighlight(event.rect, event.ref);
      } else if (event.type === 'click') {
        moveTo(event.x, event.y);
        ripple(event.x, event.y);
        cursor.setAttribute('data-down', '1');
        var downTimer = setTimeout(function () { cursor.removeAttribute('data-down'); }, 180);
        void downTimer;
        if (event.rect) placeHighlight(event.rect, event.ref);
      } else if (event.type === 'input') {
        if (event.rect) {
          moveTo(event.rect.x, event.rect.y + event.rect.height / 2);
          placeHighlight(event.rect, event.ref);
          inputMark.style.left = Math.max(8, Math.min(window.innerWidth - 230, event.rect.x - (event.rect.width || 0) / 2)) + 'px';
          inputMark.style.top = Math.max(8, event.rect.y + (event.rect.height || 0) / 2 + 14) + 'px';
          inputMark.querySelector('span').textContent = (event.text || '') + (event.count ? ' · ' + event.count : '');
          inputMark.setAttribute('data-on', '1');
        }
      } else if (event.type === 'key') {
        inputMark.style.left = Math.max(8, Math.min(window.innerWidth - 230, pos.x - 40)) + 'px';
        inputMark.style.top = Math.max(8, pos.y + 26) + 'px';
        inputMark.querySelector('span').textContent = (event.text || '');
        inputMark.setAttribute('data-on', '1');
      } else if (event.type === 'page') {
        host.setAttribute('data-page', '1');
        if (pageTimer) clearTimeout(pageTimer);
        pageTimer = setTimeout(function () { host.removeAttribute('data-page'); }, 1400);
      } else if (event.type === 'clear') {
        inputMark.removeAttribute('data-on');
        highlight.removeAttribute('data-on');
        cursor.removeAttribute('data-hover');
        followEl = null;
      }
    },
    destroy: function () {
      if (livenessTimer) { clearTimeout(livenessTimer); livenessTimer = null; }
      stopMotion();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', applyTheme);
      if (scheme && scheme.removeEventListener) scheme.removeEventListener('change', applyTheme);
      if (host.parentNode) host.parentNode.removeChild(host);
      delete globalThis[KEY];
    }
  };
  globalThis[KEY] = api;
  livenessTimer = setTimeout(checkLiveness, 2000);
  setState({ mode: 'ai', status: 'waiting', phase: 'waiting', action: 'none', task: '' });
})()`;
}
