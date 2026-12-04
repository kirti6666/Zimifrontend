/* The flat design's corner contract for the visual tests: every element keeps
   10px corners except the circles web/flat.css keeps for Back and the close/more
   buttons beside it, every call action, avatars with their badges and rings,
   switches and the pull-to-refresh spinner. Keep ROUND in step with the round
   list in web/flat.css. Private text messages use the explicitly requested
   grouped 18px/4px geometry listed in CHAT_CORNERS below. Search and inbox
   controls use the compact scoped exceptions in REFERENCE_CORNERS. */
const AVATARS = '.av,.ringorb,.zc-avatar,.zu-avatar,.zp-avatar,.zp-summary-avatar,.zh-creator-face,.zpc-avatar,.hc-identity-avatar,.zc-photo-avatar,.zh-precall-avatar,.zh-story-ring,.zh-live-ring,.pcav,.editavatar .pic,.zh-user-avatar';
const ROUND = [
  '.zp-simple-settings .zp-topup>span',
  '.zn-avatar,.zn-avatar>img,.zn-unread-dot,.zn-header .zn-filter-toggle',
  '.zb-back,button[aria-label^="Back"],button[aria-label^="Close"],.zu-toolbar-more,.zu-icon-button,.zu-add-photo,.zr-round,.zb-lens-swatch',
  '.zh-creator-call,.voiceend,.ringact .accept,.ring-spinner,.zr-hangup,.zr-decline,.zr-call-topup,.hc-accept,.hc-decline',
  '.zh-user-actions>button,.zh-user-avatar,.zh-user-avatar>i',
  '.zh-profile-filter-dot',
  '.hc-preview-tools>button,.zv-actions button,.zv-controls button,.zh-call-controls button,.incban button,.zc-thread-actions>button,.zc-voice-play,.zc-thread-reference .zc-composer-send,.zc-thread-reference .zc-call-icon,.zc-thread-reference .zc-gift-value',
  '.av,.ringorb,.zc-avatar,.zu-avatar,.zu-avatar-preview-media,.zu-avatar-preview-media>img,.zp-avatar,.zp-summary-avatar,.zh-creator-face,.zpc-avatar,.zpc-orbit,.zpc-avatar-badge',
  '.hc-identity-avatar,.hc-host-avatar,.zc-photo-avatar,.zh-precall-avatar,.zh-skeleton-avatar,.zt-mini-avatars>i',
  '.zh-story-ring,.zh-live-ring,.pcav,.editavatar,.editavatar .pic,.editavatar .mediaedit,.zu-owner-camera,.zh-verified,.zu-verified',
  '.zp-switch,.zp-switch>i,.hc-switch,.themeswitch,.themeswitch i,.switch,#zimi-pull,.zc-call-badge,.zc-call-back,.zlb-avatar',
  `:is(${AVATARS})>:is(img,video,svg,.zh-photo,.zh-fallback,.zf-face)`,
].join(',');

const STRAIGHT='html,body,.app,#top,#scroll-root,#screen,hr,[role=separator],.nav,.zu-actionbar,.zu-stats>div,.zu-skeleton-stats,.zu-details>div,.zu-option,.zp-stats,.zp-stats>div,.zp-wallet-actions,.zw-history,.zw-gift-footer,.hs-gift-footer,.zpost-visibility,.zpost-header,.zu-photo-dialog,.zu-relationships-dialog,.zu-avatar-dialog,.zu-avatar-dialog>header,.zu-feed,.zu-feed-header,.zu-feed-post,.zu-feed-media,.zu-feed-media>img,.zu-feed-media>video,.zu-comments-backdrop,.zc-chips,.zt-card-foot,.zpc-details>i,.zt-mini-nav i,.zh-flag,.zhs-fill,.zhs-gridline,.editdetails-card>.editgroup,.editlocation-grid,.editlocation-grid>.editgroup,.edit-save-bar';
// Corners are top-left, top-right, bottom-right, bottom-left.
// Specific groups precede the standalone fallback. Do not extend this exception
// to .bub generally: call cards, voice, media and gifts retain their geometry.
const CHAT_CORNERS = [
  ['.zc-message-banner', [18, 18, 18, 18]],
  ['.zc-thread-reference .zc-composer-field', [24, 24, 24, 24]],
  ['.zc-thread-reference .zc-call-bubble', [18, 18, 18, 18]],
  ['.zc-msg.zc-receipt-boundary+.zc-msg.zc-receipt-boundary .zc-text-bubble', [18, 18, 18, 18]],
  ['.zc-msg.mine.zc-receipt-boundary:is(.zc-group-middle,.zc-group-end) .zc-text-bubble', [18, 4, 18, 18]],
  ['.zc-msg.theirs.zc-receipt-boundary:is(.zc-group-middle,.zc-group-end) .zc-text-bubble', [4, 18, 18, 18]],
  ['.zc-msg.zc-receipt-boundary .zc-text-bubble', [18, 18, 18, 18]],
  ['.zc-msg.zc-receipt-boundary+.zc-msg.mine:is(.zc-group-start,.zc-group-middle) .zc-text-bubble', [18, 18, 4, 18]],
  ['.zc-msg.zc-receipt-boundary+.zc-msg.theirs:is(.zc-group-start,.zc-group-middle) .zc-text-bubble', [18, 18, 18, 4]],
  ['.zc-msg.zc-receipt-boundary+.zc-msg .zc-text-bubble', [18, 18, 18, 18]],
  ['.zc-msg.theirs.zc-group-start .zc-text-bubble', [18, 18, 18, 4]],
  ['.zc-msg.theirs.zc-group-middle .zc-text-bubble', [4, 18, 18, 4]],
  ['.zc-msg.theirs.zc-group-end .zc-text-bubble', [4, 18, 18, 18]],
  ['.zc-msg.mine.zc-group-start .zc-text-bubble', [18, 18, 4, 18]],
  ['.zc-msg.mine.zc-group-middle .zc-text-bubble', [18, 4, 4, 18]],
  ['.zc-msg.mine.zc-group-end .zc-text-bubble', [18, 4, 18, 18]],
  ['.zc-msg .zc-text-bubble', [18, 18, 18, 18]],
];
const REFERENCE_CORNERS = [
  ['.zp-simple-settings .zp-wallet', [12, 12, 12, 12]],
  ['.zh-search-header>.zh-search-field', [11, 11, 11, 11]],
  ['.zh-search .zh-profile-filters>button>span,.zn-reference .zn-row-action>span', [7, 7, 7, 7]],
  ['.zn-reference .zn-categories button>span,.zn-reference .zn-gift-art', [8, 8, 8, 8]],
];
module.exports = { ROUND, STRAIGHT, CHAT_CORNERS, REFERENCE_CORNERS };
