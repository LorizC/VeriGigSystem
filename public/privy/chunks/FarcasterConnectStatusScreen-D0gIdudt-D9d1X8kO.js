import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n as t,t as n}from"./jsx-runtime-ClzDbNfR.js";import{t as r}from"./lib-rWjn9wCI.js";import{s,t as a}from"./Loader-UAZqxsnw-BeODusvQ.js";import{t as u}from"./OpenLink-CUpJ1mOr-CYWhFHH9.js";import{t as i}from"./QrCode-Bs_0oHCg-Rmv24rlm.js";import{t as c}from"./check-iRIQZVvA.js";import{t as l}from"./copy-Bnjd4P4t.js";import{o}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{t as d}from"./LabelXs-oqZNqbm_-hpHYcYnL.js";import{A,S,U as h,m,v}from"./user-D5xiIl3N-Te27Fszk.js";import{s as _,t as g}from"./errors-DfUuyeiY-dGvyZra6.js";import{t as y}from"./shouldProceedtoEmbeddedWalletCreationFlow-B49sk_WC-DDYJ0viG.js";import{t as b}from"./ScreenLayout-KqUZAt8c-CXB1pp8L.js";import{t as x}from"./farcaster-DPlSjvF5-RQS9f-le.js";var p=n(),C=e(t(),1),w=e(r(),1),T=s.div`
  width: 100%;
`,E=s.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem;
  height: 56px;
  background: ${e=>e.$disabled?`var(--privy-color-background-2)`:`var(--privy-color-background)`};
  border: 1px solid var(--privy-color-foreground-4);
  border-radius: var(--privy-border-radius-md);

  &:hover {
    border-color: ${e=>e.$disabled?`var(--privy-color-foreground-4)`:`var(--privy-color-foreground-3)`};
  }
`,D=s.div`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
`,O=s.span`
  display: block;
  font-size: 16px;
  line-height: 24px;
  color: ${e=>e.$disabled?`var(--privy-color-foreground-2)`:`var(--privy-color-foreground)`};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  /* Single-line truncation: as a flex item this would otherwise be floored at its
     min-content width, so min-width: 0 lets it shrink and the ellipsis land at the
     container edge. */
  min-width: 0;

  @media (min-width: 441px) {
    font-size: 14px;
    line-height: 20px;
  }
`,k=s(O)`
  color: var(--privy-color-foreground-3);
  font-style: italic;
`,f=s(d)`
  margin-bottom: 0.5rem;
`,j=s(o)`
  && {
    gap: 0.375rem;
    font-size: 14px;
    flex-shrink: 0;
  }
`,M=({value:e,title:t,placeholder:n,className:r,showCopyButton:s=!0,truncate:a,maxLength:u=40,disabled:i=!1})=>{let[o,d]=C.useState(!1),A=a&&e?((e,t,n)=>{if((e=e.startsWith(`https://`)?e.slice(8):e).length<=n)return e;if(t===`middle`){let t=Math.ceil(n/2)-2,r=Math.floor(n/2)-1;return`${e.slice(0,t)}...${e.slice(-r)}`}return`${e.slice(0,n-3)}...`})(e,a,u):e;return C.useEffect((()=>{if(o){let e=setTimeout((()=>d(!1)),3e3);return()=>clearTimeout(e)}}),[o]),p.jsxs(T,{className:r,children:[t&&p.jsx(f,{children:t}),p.jsxs(E,{$disabled:i,children:[p.jsx(D,{children:e?p.jsx(O,{$disabled:i,title:e,children:A}):p.jsx(k,{$disabled:i,children:n||`No value`})}),s&&e&&p.jsx(j,{onClick:function(t){t.stopPropagation(),navigator.clipboard.writeText(e).then((()=>d(!0))).catch(console.error)},size:`sm`,children:p.jsxs(p.Fragment,o?{children:[`Copied`,p.jsx(c,{size:14})]}:{children:[`Copy`,p.jsx(l,{size:14})]})})]})]})},N=({connectUri:e,loading:t,success:n,errorMessage:r,onBack:s,onClose:c,onOpenFarcaster:l})=>p.jsx(b,w.isMobile||t?w.isIOS?{title:r?r.message:`Sign in with Farcaster`,subtitle:r?r.detail:`To sign in with Farcaster, please open the Farcaster app.`,icon:x,iconVariant:`loading`,iconLoadingStatus:{success:n,fail:!!r},primaryCta:e&&l?{label:`Open Farcaster app`,onClick:l}:void 0,onBack:s,onClose:c,watermark:!0}:{title:r?r.message:`Signing in with Farcaster`,subtitle:r?r.detail:`This should only take a moment`,icon:x,iconVariant:`loading`,iconLoadingStatus:{success:n,fail:!!r},onBack:s,onClose:c,watermark:!0,children:e&&w.isMobile&&p.jsx(F,{children:p.jsx(u,{text:`Take me to Farcaster`,url:e,color:`#8a63d2`})})}:{title:`Sign in with Farcaster`,subtitle:`Scan with your phone's camera to continue.`,onBack:s,onClose:c,watermark:!0,children:p.jsxs(I,{children:[p.jsx(L,{children:e?p.jsx(i,{url:e,size:275,squareLogoElement:x}):p.jsx(B,{children:p.jsx(a,{})})}),p.jsxs(R,{children:[p.jsx(z,{children:`Or copy this link and paste it into a phone browser to open the Farcaster app.`}),e&&p.jsx(M,{value:e,truncate:`end`,maxLength:30,showCopyButton:!0,disabled:!0})]})]})}),P={component:()=>{let{authenticated:e,logout:t,ready:n,user:r}=S(),{lastScreen:s,navigate:a,navigateBack:u,setModalData:i}=v(),c=m(),{getAuthFlow:l,loginWithFarcaster:o,closePrivyModal:d,createAnalyticsEvent:b}=A(),[x,w]=C.useState(void 0),[T,E]=C.useState(!1),[D,O]=C.useState(!1),k=C.useRef([]),f=l(),j=f?.meta.connectUri;return C.useEffect((()=>{let e=Date.now(),t=setInterval((async()=>{let n=await f.pollForReady.execute(),r=Date.now()-e;if(n){clearInterval(t),E(!0);try{await o(),O(!0)}catch(e){let t={retryable:!1,message:`Authentication failed`};if(e?.privyErrorCode===_.ALLOWLIST_REJECTED)return void a(`AllowlistRejectionScreen`);if(e?.privyErrorCode===_.USER_LIMIT_REACHED)return console.error(new g(e).toString()),void a(`UserLimitReachedScreen`);if(e?.privyErrorCode===_.USER_DOES_NOT_EXIST)return void a(`AccountNotFoundScreen`);if(e?.privyErrorCode===_.LINKED_TO_ANOTHER_USER)t.detail=e.message??`This account has already been linked to another user.`;else{if(e?.privyErrorCode===_.ACCOUNT_TRANSFER_REQUIRED&&e.data?.data?.nonce)return i({accountTransfer:{nonce:e.data?.data?.nonce,account:e.data?.data?.subject,displayName:e.data?.data?.account?.displayName,linkMethod:`farcaster`,embeddedWalletAddress:e.data?.data?.otherUser?.embeddedWalletAddress,farcasterEmbeddedAddress:e.data?.data?.otherUser?.farcasterEmbeddedAddress}}),void a(`LinkConflictScreen`);e?.privyErrorCode===_.INVALID_CREDENTIALS?(t.retryable=!0,t.detail=`Something went wrong. Try again.`):e?.privyErrorCode===_.TOO_MANY_REQUESTS&&(t.detail=`Too many requests. Please wait before trying again.`)}w(t)}}else r>12e4&&(clearInterval(t),w({retryable:!0,message:`Authentication failed`,detail:`The request timed out. Try again.`}))}),2e3);return()=>{clearInterval(t),k.current.forEach((e=>clearTimeout(e)))}}),[]),C.useEffect((()=>{if(n&&e&&D&&r){if(c?.legal.requireUsersAcceptTerms&&!r.hasAcceptedTerms){let e=setTimeout((()=>{a(`AffirmativeConsentScreen`)}),h);return()=>clearTimeout(e)}D&&(y(r,c.embeddedWallets)?k.current.push(setTimeout((()=>{i({createWallet:{onSuccess:()=>{},onFailure:e=>{console.error(e),b({eventName:`embedded_wallet_creation_failure_logout`,payload:{error:e,screen:`FarcasterConnectStatusScreen`}}),t()},callAuthOnSuccessOnClose:!0}}),a(`EmbeddedWalletOnAccountCreateScreen`)}),1400)):k.current.push(setTimeout((()=>d({shouldCallAuthOnSuccess:!0,isSuccess:!0})),1400)))}}),[D,n,e,r]),p.jsx(N,{connectUri:j,loading:T,success:D,errorMessage:x,onBack:s?u:void 0,onClose:()=>d(),onOpenFarcaster:()=>{j&&(window.location.href=j)}})}},F=s.div`
  margin-top: 24px;
`,I=s.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
`,L=s.div`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 275px;
`,R=s.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
`,z=s.div`
  font-size: 0.875rem;
  text-align: center;
  color: var(--privy-color-foreground-2);
`,B=s.div`
  position: relative;
  width: 82px;
  height: 82px;
`;export{P as FarcasterConnectStatusScreen,P as default,N as FarcasterConnectStatusView};