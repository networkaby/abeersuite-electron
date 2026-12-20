import Script from "next/script";
import { loadTrackingCodes } from "@/shared/lib/shop/trackingCodes.server";
import { SHOP_APP_PLAY_URL, SHOP_NATIVE_UA } from "@/shared/lib/device/shopApp";
import { FIRST_OPEN_KEY, GA_USER_KEY } from "@/shared/lib/shop/trackingCodes";
import CustomTrackingHtml from "./CustomTrackingHtml";

/**
 * `cc` = customer_channel: "app" inside the customer app's WebView (its user
 * agent carries SHOP_NATIVE_UA), else "website". Worked out in the browser, not
 * from a prop, because gateway returns land the app on website pages
 * (/shop/order/…) and the shop pages stay cached.
 * `uid` = the signed-in customer's number, remembered at sign-in
 * (rememberTrackedUser) — GA4's User ID, so one person on app and website is
 * one user. Never a name, phone or email.
 */
const CONTEXT_JS = `var cc=navigator.userAgent.indexOf('${SHOP_NATIVE_UA}')>-1?'app':'website';var uid=null;try{uid=localStorage.getItem('${GA_USER_KEY}')}catch(e){}`;

/**
 * Sent from the inline GA4 script itself, so nothing waits on React:
 * - `app_first_open` — the first time the app opens on this phone (stored
 *   flag), with the app build from the user agent (`NSShopApp/<build>`).
 *   Installs and uninstalls themselves are counted by Google Play Console.
 * - `app_install_click` — any "Get it on Google Play" link for our app, with
 *   the page it was on. One click listener covers the banner, footer and /app.
 */
/**
 * `__later(fn)` runs fn on the visitor's first tap, scroll or key, or 4 s after
 * the page has loaded, whichever comes first. The tag libraries (Google, Meta,
 * TikTok, Clarity) are fetched through it, so they never compete with the shop
 * page for the phone's first seconds. Their small inline stubs still start at
 * once and queue every event (PageView, Purchase, …), so nothing is lost.
 */
const LATER_JS = `window.__later=window.__later||function(f){var d=0,go=function(){if(d)return;d=1;['pointerdown','keydown','scroll','touchstart'].forEach(function(t){removeEventListener(t,go,true)});f()};['pointerdown','keydown','scroll','touchstart'].forEach(function(t){addEventListener(t,go,{capture:true,passive:true,once:true})});var w=function(){setTimeout(go,4000)};document.readyState==='complete'?w():addEventListener('load',w)};`;

/** Adds an async <script src> through __later. */
const laterScript = (src: string) =>
    `__later(function(){var t=document.createElement('script');t.async=true;t.src=${src};document.head.appendChild(t)});`;

const ga4EventsJs = () =>
    `if(cc==='app'){try{if(!localStorage.getItem('${FIRST_OPEN_KEY}')){var u=navigator.userAgent,i=u.indexOf('${SHOP_NATIVE_UA}/'),b=i>-1?parseInt(u.slice(i+${SHOP_NATIVE_UA.length + 1}),10):NaN;gtag('event','app_first_open',{app_build:isNaN(b)?'unknown':String(b)});localStorage.setItem('${FIRST_OPEN_KEY}','1')}}catch(e){}}` +
    `document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href*="${SHOP_APP_PLAY_URL}"]'):null;if(a)gtag('event','app_install_click',{link_page:location.pathname})},true);`;

/**
 * Settings → Tracking Codes, on every customer page: the (external) layout
 * (store, shop, legal, sign-in, /app, portal) and the customer app's screens
 * (m-shop-app layout) — never office, staff or a counter. Every GA4 hit carries
 * `customer_channel` (event parameter + user property) and Tag Manager gets it
 * in the dataLayer, so App vs Website is one dimension in GA4 (Admin → Custom
 * definitions → `customer_channel`). Sign-in, sign-up and purchase events come
 * from trackingCodes.ts. The ids
 * are already checked against TRACKING_ID_PATTERNS by normalizeTrackingCodes, so
 * putting them inside inline script is safe. Codes are cached
 * (loadTrackingCodes), so this adds no DB read per visit.
 */
export default async function StorefrontTracking() {
    const c = await loadTrackingCodes();
    const ga4 = c.ga4Enabled && c.ga4Id;
    const gtm = c.gtmEnabled && c.gtmId;
    const meta = c.metaPixelEnabled && c.metaPixelId;
    const tiktok = c.tiktokPixelEnabled && c.tiktokPixelId;
    const clarity = c.clarityEnabled && c.clarityId;
    const custom = c.customEnabled && (c.customHead.trim() || c.customBody.trim());

    return (
        <>
            {/* Site-ownership tags — React hoists <meta> into <head>. Blank = no tag. */}
            {c.verifyGoogle && <meta name="google-site-verification" content={c.verifyGoogle} />}
            {c.verifyBing && <meta name="msvalidate.01" content={c.verifyBing} />}
            {c.verifyMeta && <meta name="facebook-domain-verification" content={c.verifyMeta} />}
            {c.verifyPinterest && <meta name="p:domain_verify" content={c.verifyPinterest} />}
            {ga4 && (
                <>
                    <Script id="tc-ga4" strategy="afterInteractive">
                        {`${LATER_JS}${laterScript(`'https://www.googletagmanager.com/gtag/js?id=${ga4}'`)}${CONTEXT_JS}window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('set','user_properties',{customer_channel:cc});gtag('config','${ga4}',uid?{customer_channel:cc,user_id:uid}:{customer_channel:cc});${ga4EventsJs()}`}
                    </Script>
                </>
            )}
            {gtm && (
                <Script id="tc-gtm" strategy="afterInteractive">
                    {`${CONTEXT_JS}(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push(uid?{customer_channel:cc,user_id:uid}:{customer_channel:cc});w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtm}');`}
                </Script>
            )}
            {gtm && (
                // Tag Manager's own fallback for visitors with JavaScript turned off.
                <noscript>
                    <iframe
                        src={`https://www.googletagmanager.com/ns.html?id=${gtm}`}
                        height="0"
                        width="0"
                        style={{ display: "none", visibility: "hidden" }}
                    />
                </noscript>
            )}
            {meta && (
                <Script id="tc-meta" strategy="afterInteractive">
                    {`${LATER_JS}!function(f,n){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[]}(window);${laterScript("'https://connect.facebook.net/en_US/fbevents.js'")}fbq('init','${meta}');fbq('track','PageView');`}
                </Script>
            )}
            {tiktok && (
                <Script id="tc-tiktok" strategy="afterInteractive">
                    {`${LATER_JS}!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};__later(function(){ttq.load('${tiktok}')});ttq.page();}(window,document,'ttq');`}
                </Script>
            )}
            {clarity && (
                <Script id="tc-clarity" strategy="afterInteractive">
                    {`${LATER_JS}window.clarity=window.clarity||function(){(window.clarity.q=window.clarity.q||[]).push(arguments)};${laterScript(`'https://www.clarity.ms/tag/${clarity}'`)}`}
                </Script>
            )}
            {custom && <CustomTrackingHtml head={c.customHead} body={c.customBody} />}
        </>
    );
}
