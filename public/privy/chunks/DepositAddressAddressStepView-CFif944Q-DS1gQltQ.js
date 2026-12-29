import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n as t,t as n}from"./jsx-runtime-ClzDbNfR.js";import{t as L}from"./hourglass-CKtXW3RF.js";import{t as D}from"./check-iRIQZVvA.js";import{t as r}from"./createLucideIcon-yeVbyo-j.js";import{t as O}from"./chevron-up-F_K_3KPO.js";import{t as k}from"./chevron-down-BwvvX4s3.js";import{t as F}from"./triangle-alert-CR0Sv_xX.js";import{s as l}from"./Loader-UAZqxsnw-BeODusvQ.js";import{_,a,b,g,h,n as m,s,t as N,v,y}from"./styles-DNKrjXAK-zfKRlHaL.js";import{t as w}from"./ScreenLayout-KqUZAt8c-CXB1pp8L.js";import{l as x}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{t as S}from"./QrCode-Bs_0oHCg-Rmv24rlm.js";import{a as C,c as ee,d as te,f,g as T,h as E,i,o,p,r as A,s as j,t as M,u,y as P}from"./floating-ui.react-DUuRgoxx.js";import{c}from"./esm-33hHX0ax.js";import{n as I}from"./CopyableText-CQapvaMr-Bov7JEfK.js";import{d}from"./prepareFundingModalData-B1p23j6y-DyytFuMS.js";var R=r(`info`,[[`circle`,{cx:`12`,cy:`12`,r:`10`,key:`1mglay`}],[`path`,{d:`M12 16v-4`,key:`1dtifu`}],[`path`,{d:`M12 8h.01`,key:`e9boi3`}]]),z=r(`qr-code`,[[`rect`,{width:`5`,height:`5`,x:`3`,y:`3`,rx:`1`,key:`1tu5fj`}],[`rect`,{width:`5`,height:`5`,x:`16`,y:`3`,rx:`1`,key:`1v8r4q`}],[`rect`,{width:`5`,height:`5`,x:`3`,y:`16`,rx:`1`,key:`1x03jg`}],[`path`,{d:`M21 16h-3a2 2 0 0 0-2 2v3`,key:`177gqh`}],[`path`,{d:`M21 21v.01`,key:`ents32`}],[`path`,{d:`M12 7v3a2 2 0 0 1-2 2H7`,key:`8crl2c`}],[`path`,{d:`M3 12h.01`,key:`nlz23k`}],[`path`,{d:`M12 3h.01`,key:`n36tog`}],[`path`,{d:`M12 16v.01`,key:`133mhm`}],[`path`,{d:`M16 12h1`,key:`1slzba`}],[`path`,{d:`M21 12v.01`,key:`1lwtk9`}],[`path`,{d:`M12 21v-1`,key:`1880an`}]]),B=e(t(),1),V=n(),H=class extends B.Component{static getDerivedStateFromError(){return{hasError:!0}}componentDidCatch(e,t){this.props.onError(e)}componentDidUpdate(e){e.resetKey!==this.props.resetKey&&this.state.hasError&&this.setState({hasError:!1})}render(){return this.state.hasError?null:this.props.children}constructor(...e){super(...e),this.state={hasError:!1}}};function U(e,t){let n=Number(e);if(!Number.isFinite(n)||n===0)return e;let r=t==null?n:n/10**t;return r>=1e3?new Intl.NumberFormat(`en-US`,{maximumFractionDigits:2}).format(r):r>=1?new Intl.NumberFormat(`en-US`,{maximumFractionDigits:4}).format(r):r>=1e-4?new Intl.NumberFormat(`en-US`,{maximumFractionDigits:6}).format(r):new Intl.NumberFormat(`en-US`,{maximumSignificantDigits:4}).format(r)}function W({address:e,caip2:t,config:n}){for(let r of n.currencies){let n=r.chains.find((n=>n.caip2===t&&n.address.toLowerCase()===e.toLowerCase()));if(n)return{symbol:r.symbol.toUpperCase(),decimals:n.decimals}}return{symbol:e,decimals:void 0}}function G(e,t){let n=t[e];return n?.displayName??n?.display_name??e}function K(e,t){return e.chains.filter((e=>!0===e.can_be_relay_deposit_source)).map((e=>{let n=t.chains[e.caip2];return n?{caip2:e.caip2,displayName:n.displayName,iconUrl:n.iconUrl,vmType:n.vmType,currencyAddress:e.address,currencyDecimals:e.decimals}:null})).filter((e=>e!==null))}function q(e,t){if(!e.chains[t.destinationChain])return`Unsupported destination chain: "${t.destinationChain}". Check that the chain is in CAIP-2 format (e.g. "eip155:8453") and is supported for deposit addresses.`;let n=t.destinationCurrency.toLowerCase();return e.currencies.some((e=>e.chains.some((e=>e.caip2===t.destinationChain&&e.address.toLowerCase()===n))))?null:`Unsupported destination currency "${t.destinationCurrency}" on chain "${t.destinationChain}". Check that this token address is supported on the specified chain.`}var ne=new Set([`ROUTE_UNAVAILABLE`,`UNEXPECTED_STATE`,`TIMEOUT_WAITING_FOR_NEXT_ORDER`,`TIMEOUT_ORDER_COMPLETION`,`DEPOSIT_FAILED`,`DEPOSIT_REFUNDED`,`USER_EXITED`,`AMOUNT_TOO_LOW`,`INSUFFICIENT_LIQUIDITY`,`UNSUPPORTED_CHAIN`,`UNSUPPORTED_CURRENCY`,`UNSUPPORTED_ROUTE`,`NO_SWAP_ROUTES_FOUND`,`NO_INTERNAL_SWAP_ROUTES_FOUND`,`NO_QUOTES`,`SANCTIONED_WALLET_ADDRESS`,`REFUND_WALLET_CREATION_FAILED`,`DEPOSIT_ADDRESSES_NOT_ENABLED`,`NOT_AUTHENTICATED`]);function J(e){return function(e){return ne.has(e)}(e)?e:`UNKNOWN_ERROR`}var Y=({trackingUrl:e,onViewBlockExplorer:t,onClose:n})=>{let r=e&&t?()=>{t(),window.open(e,`_blank`,`noopener,noreferrer`)}:void 0;return V.jsx(w,{icon:L,iconVariant:`subtle`,title:`Transfer in progress`,subtitle:`Your deposit was received and the transfer is now processing.`,showClose:!0,onClose:n,secondaryCta:r?{label:`View on block explorer ↗`,onClick:r}:void 0,watermark:!1,children:V.jsxs(_,{children:[V.jsxs(a,{children:[V.jsx(g,{$status:`done`,children:V.jsx(D,{size:14,color:`var(--privy-color-icon-success)`,strokeWidth:2})}),V.jsx(m,{children:`Deposit received`})]}),V.jsx(s,{}),V.jsxs(a,{children:[V.jsx(g,{$status:`active`,children:V.jsx(X,{})}),V.jsx(m,{children:`Bridging`})]}),V.jsx(s,{}),V.jsxs(a,{children:[V.jsx(g,{$status:`pending`}),V.jsx(m,{children:`Funds arrived`})]})]})})},X=l.span`
  width: 0.75rem;
  height: 0.75rem;
  border: 2px solid var(--privy-color-foreground-3);
  border-bottom-color: transparent;
  border-radius: 50%;
  display: inline-block;
  animation: spin 1s linear infinite;

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
`;function Z({address:e,onClick:t}){let[n,r]=B.useState(!1);return V.jsx(V.Fragment,{children:n?V.jsx(re,{onClick:()=>r(!1),style:{marginTop:`1.5rem`},children:V.jsx(S,{url:e,size:312,hideLogo:!0})}):V.jsxs(ie,{title:`Click to copy address`,onClick:t,style:{marginTop:`1.5rem`},children:[V.jsxs(ae,{children:[V.jsx(oe,{children:`Deposit address`}),V.jsx(se,{children:e})]}),V.jsx(ce,{children:V.jsx(le,{type:`button`,onClick:e=>{e.stopPropagation(),r(!0)},children:V.jsx(z,{size:16,color:`var(--privy-color-icon-muted)`})})})]})})}var re=l.div`
  display: flex;
  justify-content: center;
  align-items: center;
  cursor: pointer;
  overflow: hidden;
`,ie=l.div`
  display: flex;
  border-radius: var(--privy-border-radius-md);
  background: var(--privy-color-background-clicked);
  padding: 1rem;
  cursor: pointer;
  gap: 0.5rem;
`,ae=l.div`
  flex: 1;
  min-width: 0;
  text-align: left;
`,oe=l.div`
  font-size: 0.75rem;
  color: var(--privy-color-icon-muted);
  line-height: 1rem;
  margin-bottom: 0.25rem;
`,se=l.div`
  word-break: break-all;
  font-size: 0.875rem;
  font-family: ui-monospace, monospace;
  font-weight: 500;
  line-height: 1.375rem;
  color: var(--privy-color-foreground);
`,ce=l.div`
  width: 1.5rem;
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  padding-top: 0.25rem;
`,le=l.button`
  && {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    border: none;
    background: transparent;
    cursor: pointer;
    outline: none;
    box-shadow: none;
    border-radius: var(--privy-border-radius-xs);

    &:hover {
      background: var(--privy-color-background);
    }

    &:focus,
    &:focus-visible {
      outline: none;
      box-shadow: none;
    }
  }
`,Q=e=>/^0x/i.test(e)||e.length>16;function ue({quote:e,selectedCurrency:t,selectedChain:n,destinationSymbol:r,destinationChainName:D,destinationAsset:L}){let[l,_]=B.useState(!1),a=t.symbol.toUpperCase(),g=n.displayName,h=B.useRef(null);return V.jsxs(de,{children:[V.jsxs(et,{onClick:B.useCallback((()=>{let e=document.getElementById(`privy-modal-content`);e&&(h.current&&clearTimeout(h.current),e.style.transition=`none`,h.current=setTimeout((()=>{e.style.transition=``,h.current=null}),160)),_((e=>!e))}),[]),children:[V.jsxs(tt,{children:[t.logoURI&&V.jsx(N,{src:t.logoURI,alt:a,style:{width:`2rem`,height:`2rem`}}),n.iconUrl&&V.jsx(nt,{src:n.iconUrl,alt:g})]}),V.jsxs(rt,{children:[V.jsx(it,{children:`You send`}),V.jsxs(at,{children:[a,` on `,g]})]}),V.jsx(ot,{children:V.jsx(l?O:k,{size:16})})]}),V.jsx(lt,{$expanded:l,children:V.jsx(ut,{children:V.jsxs(st,{children:[e.indicative_rate&&V.jsxs(b,{children:[V.jsx(y,{children:`Conversion rate`}),V.jsxs(v,{style:{display:`flex`,alignItems:`center`,gap:`0.25rem`},children:[c.formatConversionRate({rate:e.indicative_rate,sourceSymbol:a,destinationSymbol:r.toUpperCase()}),V.jsx(dt,{content:`Estimated rate based on current market conditions. Final execution price may vary depending on transfer size and routing.`})]})]}),V.jsxs(b,{children:[V.jsx(y,{children:`Receive`}),V.jsxs(v,{children:[r&&!Q(r)?r.toUpperCase():Q(L)?d(L):L.toUpperCase(),D?` on ${D}`:``]})]}),e.slippage_bps!=null&&V.jsxs(b,{children:[V.jsx(y,{children:`Max slippage`}),V.jsxs(v,{children:[(e.slippage_bps/100).toFixed(1),`%`]})]}),e.refund_address&&V.jsxs(b,{children:[V.jsx(y,{children:`Refund address`}),V.jsx(v,{children:V.jsx(I,{value:e.refund_address,iconOnly:!0,iconSize:11,children:d(e.refund_address,4,4)})})]})]})})}),V.jsxs(ct,{children:[V.jsx(F,{size:16,color:`var(--privy-color-icon-muted)`,style:{flexShrink:0}}),V.jsxs($,{children:[`Only send `,V.jsx(`strong`,{children:a}),` on `,V.jsx(`strong`,{children:g}),`. Other assets may be lost.`]})]})]})}var de=l.div`
  border-radius: var(--privy-border-radius-md);
  border: 1px solid var(--privy-color-foreground-4);
  overflow: hidden;
`,et=l.button`
  && {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    background: transparent;
    border: none;
    cursor: pointer;
    color: var(--privy-color-foreground);
    outline: none;
    box-shadow: none;

    &:focus,
    &:focus-visible {
      outline: none;
      box-shadow: none;
    }
  }
`,tt=l.span`
  position: relative;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
`,nt=l(h)`
  && {
    position: absolute;
    top: -0.125rem;
    right: -0.25rem;
    width: 0.75rem;
    height: 0.75rem;
    box-sizing: content-box;
    border: 1.5px solid var(--privy-color-background);
    background-color: var(--privy-color-background);
  }
`,rt=l.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
`,it=l.span`
  font-size: 0.75rem;
  color: var(--privy-color-foreground-3);
  line-height: 1rem;
`,at=l.span`
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.25rem;
`,ot=l.span`
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--privy-border-radius-full);
  background-color: var(--privy-color-background-clicked);
  color: var(--privy-color-foreground-3);
`,st=l.div`
  display: flex;
  flex-direction: column;
  padding: 0 1rem 0.75rem;

  & > * {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--privy-color-foreground-4);
  }

  & > *:last-child {
    border-bottom: none;
  }
`,ct=l.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0.75rem 0.75rem;
  padding: 0.625rem 0.75rem;
  border-radius: var(--privy-border-radius-sm);
  background: var(--privy-color-background-2);
`,$=l.span`
  font-size: 0.8125rem;
  line-height: 1.25rem;
  color: var(--privy-color-icon-muted);
  text-align: left;
`,lt=l.div`
  display: grid;
  grid-template-rows: ${({$expanded:e})=>e?`1fr`:`0fr`};
  transition: grid-template-rows 150ms ease-out;
`,ut=l.div`
  overflow: hidden;
`;function dt({content:e}){let[t,n]=B.useState(!1),{refs:r,floatingStyles:D,context:L}=o({open:t,onOpenChange:n,placement:`top`,whileElementsMounted:P,middleware:[E(6),p(),T({padding:8})]}),O=ee(L,{move:!1,handleClose:A()}),k=j(L),{getReferenceProps:F,getFloatingProps:l}=u([O,k,i(L),C(L),te(L,{role:`tooltip`})]),{isMounted:_,styles:a}=f(L,{duration:150});return V.jsxs(V.Fragment,{children:[V.jsx(`button`,{ref:r.setReference,type:`button`,"aria-label":`More information about conversion rate`,style:{display:`inline-flex`,alignItems:`center`,justifyContent:`center`,padding:0,border:`none`,background:`none`,color:`var(--privy-color-icon-muted)`,cursor:`pointer`},...F(),children:V.jsx(R,{size:14})}),_&&V.jsx(M,{root:document.getElementById(`privy-modal-content`)??void 0,children:V.jsx(en,{ref:r.setFloating,style:{...D,...a},...l(),children:e})})]})}var en=l.div`
  max-width: 13rem;
  padding: 0.5rem 0.625rem;
  border-radius: var(--privy-border-radius-sm, 0.375rem);
  background: var(--privy-color-foreground);
  color: var(--privy-color-background);
  font-size: 0.6875rem;
  line-height: 1rem;
  font-weight: 400;
  text-align: left;
  z-index: 10;
`,tn=({quote:e,selectedCurrency:t,selectedChain:n,destinationSymbol:r,destinationChainName:L,destinationAsset:O,onBack:k,onClose:F})=>{let[l,_]=B.useState(!1),a=t?.symbol?.toUpperCase()??`funds`,b=n?.displayName??``,g=async()=>{l||(await navigator.clipboard.writeText(e.deposit_address),_(!0),setTimeout((()=>_(!1)),2e3))};return V.jsxs(w,{title:`Send ${a}${b?` on ${b}`:``}`,subtitle:`Send funds to the address below. Conversion and routing handled by Relay.`,showBack:!0,onBack:k,showClose:!0,onClose:F,watermark:!1,children:[V.jsx(ue,{quote:e,selectedCurrency:t,selectedChain:n,destinationSymbol:r,destinationChainName:L,destinationAsset:O}),V.jsx(Z,{address:e.deposit_address,onClick:g}),V.jsx(x,{style:{marginTop:`1rem`,marginBottom:`0.5rem`,...l?{backgroundColor:`var(--privy-color-icon-success)`,borderColor:`var(--privy-color-icon-success)`}:{}},onClick:g,children:l?V.jsxs(V.Fragment,{children:[`Copied `,V.jsx(D,{size:16,style:{marginLeft:`0.25rem`}})]}):`Copy address`}),V.jsx(nn,{children:`Routing and bridging are handled by Relay. Privy does not control execution timing, liquidity, or transaction outcomes.`})]})},nn=l.p`
  && {
    margin: 0.5rem 0 0;
    font-size: 0.6875rem;
    line-height: 1.125rem;
    color: var(--privy-color-icon-muted);
    text-align: center;
  }
`;export{K as a,Y as c,U as i,H as l,G as n,W as o,tn as r,J as s,q as t,z as u};