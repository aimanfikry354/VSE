import { T, THEME_CSS } from "../theme";

// Site-wide hover/focus states, animations and responsive rules for the ui-* classes
// (inline styles can't express these). Rules need !important to beat inline styles.
const GLOBAL_CSS = `${THEME_CSS}
  .ui-root a:focus-visible, .ui-root button:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }
  .ui-input:focus { border-color: ${T.brand} !important; box-shadow: 0 0 0 4px ${T.brandRing}; outline: none; }
  .ui-input::placeholder { color: ${T.faint}; }
  input::-ms-reveal, input::-ms-clear { display: none; } /* Edge's own eye button: our Field has one */
  .ui-avatar-edit:hover > span:first-child { filter: brightness(0.92); }
  .ui-avatar-edit:focus-within { outline: 2px solid ${T.brand}; outline-offset: 3px; }
  .ui-notif-item:hover { background: ${T.subtle} !important; }
  .ui-pw-toggle:hover { background: ${T.subtle} !important; color: ${T.ink} !important; }

  .ui-btn:not(:disabled):active { transform: translateY(1px); }
  .ui-btn-primary:not(:disabled):hover { background: ${T.brandHover} !important; }
  .ui-btn-secondary:not(:disabled):hover { background: ${T.subtle} !important; border-color: ${T.lineStrong} !important; color: ${T.ink} !important; }
  .ui-btn-ghost:not(:disabled):hover { background: ${T.brandSoft} !important; }
  .ui-btn-danger:not(:disabled):hover { background: ${T.dangerHover} !important; }
  .ui-btn-light:not(:disabled):hover { background: ${T.brandSoft} !important; }

  .ui-chip[aria-pressed="false"]:not(:disabled):hover { border-color: ${T.brand} !important; color: ${T.brand} !important; }
  .ui-tab[aria-selected="false"]:hover { color: ${T.ink} !important; }
  /* Top bar + footer (sports-brand look, see NavBar / Footer) */
  .ui-nav-link:not([data-active="true"]):hover { color: ${T.ink} !important; box-shadow: inset 0 -3px 0 ${T.lineStrong} !important; }
  .ui-nav-link[data-active="false"]:hover { background: ${T.subtle}; }
  .ui-topbar .ui-btn-secondary { border-color: transparent !important; border-radius: 2px !important; background: transparent !important; }
  .ui-topbar .ui-btn-secondary:not(:disabled):hover { background: ${T.subtle} !important; }
  .ui-nav-action:hover { background: ${T.subtle}; }
  .ui-theme-option[aria-checked="false"]:hover { background: ${T.subtle} !important; color: ${T.ink} !important; }
  .ui-nav-cta:hover { background: ${T.nightHover} !important; }
  .ui-nav-cta-outline:hover { background: ${T.subtle} !important; }
  .ui-topstrip-link:hover { text-decoration: underline !important; text-underline-offset: 3px; }
  .ui-footer-link:hover { color: #fff !important; }
  .ui-footer-btn:hover { background: transparent !important; color: #fff !important; }
  .ui-footer-btn svg { transition: transform .15s ease; }
  .ui-footer-btn:hover svg { transform: translateX(3px); }
  .ui-root .ui-topbar a:focus-visible, .ui-root .ui-topbar button:focus-visible { outline-offset: -2px; }
  .ui-root footer a:focus-visible { outline-color: #fff; }
  .ui-row-hover:hover { background: ${T.subtle}; }
  .ui-lift { transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease; }
  .ui-lift:hover { transform: translateY(-3px); border-color: ${T.lineStrong} !important; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08) !important; }

  .ui-fade { animation: ui-fade 0.3s ease both; }
  .ui-backdrop { animation: ui-backdrop 0.2s ease both; }
  .ui-pop-in { animation: ui-pop-in 0.22s cubic-bezier(0.2, 0.9, 0.3, 1.1) both; }
  .ui-thumb:hover { border-color: ${T.brand} !important; }
  .ui-lightbox-arrow:hover { background: ${T.subtle} !important; border-color: ${T.lineStrong} !important; color: ${T.ink} !important; }
  @media (max-width: 640px) {
    .ui-lightbox { padding: 0.9rem !important; gap: 10px !important; }
    .ui-lightbox-arrow { width: 36px !important; height: 36px !important; }
  }
  .ui-drawer { animation: ui-drawer 0.28s cubic-bezier(0.2, 0.9, 0.3, 1) both; }
  .ui-pop { animation: ui-pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.25) both; }
  @keyframes ui-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @keyframes ui-backdrop { from { opacity: 0; } to { opacity: 1; } }
  @keyframes ui-pop-in { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }
  @keyframes ui-drawer { from { transform: translateX(100%); } to { transform: none; } }
  @keyframes ui-pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: scale(1); } }

  @media (prefers-reduced-motion: reduce) {
    .ui-root *, .ui-root *::before, .ui-root *::after { animation: none !important; transition: none !important; }
  }

  /* NavBar: collapse links into the menu button on small screens */
  .ui-nav-toggle { display: none !important; }
  @media (max-width: 860px) {
    .ui-nav-links, .ui-nav-actions { display: none !important; }
    .ui-nav-toggle { display: flex !important; }
  }
  @media (max-width: 600px) {
    .ui-topstrip-place, .ui-topstrip-link { display: none !important; }
  }

  /* Phones: a shopping-app layout. Bottom tab bar (MobileTabBar), a search box in the top bar, and a compact
     two-column product grid where tapping a card opens the product. */
  .ui-nav-search { display: none; }
  .ui-menu-theme { display: none; }
  .ui-tabbar { display: none; }
  @media (max-width: 640px) {
    .ui-topstrip { display: none !important; }
    .ui-topbar-row { height: 54px !important; gap: 8px !important; padding: 0 0.7rem !important; }
    .ui-logo-name, .ui-nav-theme { display: none !important; }
    .ui-nav-search { display: flex; flex: 1; min-width: 0; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 6px; background: ${T.subtle}; border: 1px solid ${T.line}; color: ${T.muted}; }
    .ui-nav-search:focus-within { border-color: ${T.brand}; box-shadow: 0 0 0 3px ${T.brandRing}; }
    .ui-nav-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: ${T.ink}; font: inherit; font-size: 14px; }
    .ui-nav-search input::placeholder { color: ${T.faint}; }
    .ui-nav-toggle button.ui-btn { width: 38px !important; height: 38px !important; }
    .ui-nav-search-off { display: none !important; } /* only the shop pages have the search box in the top bar */
    .ui-topbar-nosearch .ui-logo-name { display: inline !important; font-size: 15px !important; }
    /* the notification list opens as a sheet under the top bar, full width, instead of hanging off the bell */
    .ui-notif-panel { position: fixed !important; left: 8px !important; right: 8px !important; top: 58px !important; width: auto !important; max-height: calc(100vh - 58px - 70px - env(safe-area-inset-bottom)); display: flex; flex-direction: column; }
    .ui-notif-panel > :nth-child(2) { max-height: none !important; flex: 1; min-height: 0; overflow-y: auto; }
    .ui-menu-theme { display: flex; align-items: center; justify-content: space-between; padding: 12px 1.5rem; border-bottom: 1px solid ${T.line}; font-size: 13px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: ${T.ink}; }
    .ui-tabbar { display: grid; }
    .ui-tabbar a { -webkit-tap-highlight-color: transparent; }

    .shop-card { border-radius: 6px !important; }
    .shop-body { padding: 8px 9px 10px !important; gap: 2px !important; }
    .shop-eyebrow, .shop-actions { display: none !important; }
    .shop-name { font-size: 13px !important; line-height: 1.3 !important; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.6em; }
    .pr-page { padding: 0.6rem 0.6rem 2rem !important; }
    /* the top bar has the search box, so the shop page starts with the filters and the products */
    .pr-head, .pr-search, .pr-filterlabel { display: none !important; }
    .pr-filterbar { gap: 6px !important; margin-top: 8px !important; padding-top: 8px !important; }
    .pr-dropdown { padding: 4px 9px !important; font-size: 12.5px !important; }
    .pr-grid, .hm-products { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 8px !important; }
  }

  /* Stepper: keep only the active label on phones */
  @media (max-width: 640px) {
    .ui-step-label { display: none; }
    .ui-step-label[data-active="true"] { display: inline; }
  }

  /* Footer columns */
  @media (max-width: 860px) {
    .ui-footer-grid { grid-template-columns: 1fr 1fr !important; }
  }
  @media (max-width: 520px) {
    .ui-footer-grid { grid-template-columns: 1fr 1fr !important; row-gap: 2rem !important; }
    .ui-footer-grid > :first-child { grid-column: 1 / -1; }
    .ui-footer-bottom { flex-direction: column; align-items: flex-start !important; }
  }
`;

export default function GlobalStyles() {
  return <style>{GLOBAL_CSS}</style>;
}
