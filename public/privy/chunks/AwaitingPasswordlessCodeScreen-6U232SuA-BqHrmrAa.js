import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n as t,t as n}from"./jsx-runtime-ClzDbNfR.js";import{t as r}from"./EnvelopeIcon-DhpDO_Eg.js";import{t as i}from"./PhoneIcon-B_EdBSwX.js";import{t as a}from"./lib-rWjn9wCI.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{s as o}from"./Layouts-CaU-iybi-BHrbNl27.js";import{t as c}from"./Link-BdDilT2T-BOIzo9RD.js";import{A,S,U as d,m,v}from"./user-D5xiIl3N-Te27Fszk.js";import{s as f,t as h,u}from"./errors-DfUuyeiY-dGvyZra6.js";import{t as _}from"./shouldProceedtoEmbeddedWalletCreationFlow-B49sk_WC-DDYJ0viG.js";import{t as p}from"./ScreenLayout-KqUZAt8c-CXB1pp8L.js";var y=n(),b=e(t()),x=e(t(),1),g=b.forwardRef(function({title:e,titleId:t,...n},r){return b.createElement(`svg`,Object.assign({xmlns:`http://www.w3.org/2000/svg`,viewBox:`0 0 20 20`,fill:`currentColor`,"aria-hidden":`true`,"data-slot":`icon`,ref:r,"aria-labelledby":t},n),e?b.createElement(`title`,{id:t},e):null,b.createElement(`path`,{fillRule:`evenodd`,d:`M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z`,clipRule:`evenodd`}))}),C=e(a(),1),w=({contactMethod:e,authFlow:t,emailDomain:n,appName:a=`Privy`,whatsAppEnabled:s=!1,onBack:A,onCodeSubmit:S,onResend:d,errorMessage:m,success:v=!1,resendCountdown:f=0,onInvalidInput:h,onClearError:u,resetCodeSignal:_})=>{let[b,w]=x.useState(E);x.useEffect((()=>{w(E)}),[_]);let D=async e=>{e.preventDefault();let t=e.currentTarget.value.replace(` `,``);if(t===``)return;if(isNaN(Number(t)))return void h?.(`Code should be numeric`);u?.();let n=Number(e.currentTarget.name?.charAt(5)),r=[...t||[``]].slice(0,T-n),i=[...b.slice(0,n),...r,...b.slice(n+r.length)];w(i);let a=Math.min(Math.max(n+r.length,0),T-1);isNaN(Number(e.currentTarget.value))||document.querySelector(`input[name=code-${a}]`)?.focus(),i.every((e=>e&&!isNaN(+e)))&&(document.querySelector(`input[name=code-${a}]`)?.blur(),await S?.(i.join(``)))};return y.jsx(p,{title:`Enter confirmation code`,subtitle:y.jsxs(`span`,t===`email`?{children:[`Please check `,y.jsx(L,{children:e}),` for an email from`,` `,n??`privy.io`,` and enter your code below.`]}:{children:[`Please check `,y.jsx(L,{children:e}),` for a`,s?` WhatsApp`:``,` message from `,a,` and enter your code below.`]}),icon:t===`email`?r:i,onBack:A,showBack:!0,helpText:y.jsxs(F,{children:[y.jsxs(`span`,{children:[`Didn't get `,t===`email`?`an email`:`a message`,`?`]}),f?y.jsxs(I,{children:[y.jsx(g,{color:`var(--privy-color-foreground)`,strokeWidth:1.33,height:`12px`,width:`12px`}),y.jsx(`span`,{children:`Code sent`})]}):y.jsx(c,{as:`button`,size:`sm`,onClick:d,children:`Resend code`})]}),children:y.jsx(M,{children:y.jsx(o,{children:y.jsxs(N,{children:[y.jsx(`div`,{children:b.map(((e,t)=>y.jsx(`input`,{name:`code-${t}`,type:`text`,value:b[t],onChange:D,onKeyUp:e=>{e.key===`Backspace`&&(e=>{u?.(),w([...b.slice(0,e),``,...b.slice(e+1)]),e>0&&document.querySelector(`input[name=code-${e-1}]`)?.focus()})(t)},inputMode:`numeric`,autoFocus:t===0,pattern:`[0-9]`,className:`${v?`success`:``} ${m?`fail`:``}`,autoComplete:C.isMobile?`one-time-code`:`off`},t)))}),y.jsx(P,{$fail:!!m,$success:v,children:y.jsx(`span`,{children:m===`Invalid or expired verification code`?`Incorrect code`:m||(v?`Success!`:``)})})]})})})})},T=6,E=[,,,,,,].fill(``),D,O,k=((D=k||{})[D.RESET_AFTER_DELAY=0]=`RESET_AFTER_DELAY`,D[D.CLEAR_ON_NEXT_VALID_INPUT=1]=`CLEAR_ON_NEXT_VALID_INPUT`,D),l=((O=l||{})[O.EMAIL=0]=`EMAIL`,O[O.SMS=1]=`SMS`,O),j={component:()=>{let{navigate:e,lastScreen:t,navigateBack:n,setModalData:r,onUserCloseViaDialogOrKeybindRef:i}=v(),a=m(),{closePrivyModal:s,resendEmailCode:o,resendSmsCode:c,getAuthMeta:p,loginWithCode:b,updateWallets:g,createAnalyticsEvent:C}=A(),{authenticated:T,logout:E,user:D}=S(),{whatsAppEnabled:O}=m(),[k,l]=x.useState(!1),[j,M]=x.useState(null),[N,P]=x.useState(null),[F,I]=x.useState(0),[L,R]=x.useState(0);i.current=()=>null;let z=+!p()?.email,B=z===0?p()?.email||``:p()?.phoneNumber||``,V=d-500;return x.useEffect((()=>{if(F){let e=setTimeout((()=>{I(F-1)}),1e3);return()=>clearTimeout(e)}}),[F]),x.useEffect((()=>{if(T&&k&&D){if(a?.legal.requireUsersAcceptTerms&&!D.hasAcceptedTerms){let t=setTimeout((()=>{e(`AffirmativeConsentScreen`)}),V);return()=>clearTimeout(t)}if(_(D,a.embeddedWallets)){let t=setTimeout((()=>{r({createWallet:{onSuccess:()=>{},onFailure:e=>{console.error(e),C({eventName:`embedded_wallet_creation_failure_logout`,payload:{error:e,screen:`AwaitingPasswordlessCodeScreen`}}),E()},callAuthOnSuccessOnClose:!0}}),e(`EmbeddedWalletOnAccountCreateScreen`)}),V);return()=>clearTimeout(t)}{g();let e=setTimeout((()=>s({shouldCallAuthOnSuccess:!0,isSuccess:!0})),d);return()=>clearTimeout(e)}}}),[T,k,D]),x.useEffect((()=>{if(j&&N===0){let e=setTimeout((()=>{M(null),P(null),R((e=>e+1)),document.querySelector(`input[name=code-0]`)?.focus()}),1400);return()=>clearTimeout(e)}}),[j,N]),y.jsx(w,{contactMethod:B,authFlow:z===0?`email`:`sms`,emailDomain:a?.appearance.emailDomain,appName:a?.name,whatsAppEnabled:O,onBack:()=>n(),onCodeSubmit:async n=>{try{await b(n),l(!0)}catch(n){if(n instanceof u&&n.privyErrorCode===f.INVALID_CREDENTIALS)M(`Invalid or expired verification code`),P(0);else if(n instanceof u&&n.privyErrorCode===f.CANNOT_LINK_MORE_OF_TYPE)M(n.message);else{if(n instanceof u&&n.privyErrorCode===f.USER_LIMIT_REACHED)return console.error(new h(n).toString()),void e(`UserLimitReachedScreen`);if(n instanceof u&&n.privyErrorCode===f.USER_DOES_NOT_EXIST)return void e(`AccountNotFoundScreen`);if(n instanceof u&&n.privyErrorCode===f.LINKED_TO_ANOTHER_USER)return r({errorModalData:{error:n,previousScreen:t??`AwaitingPasswordlessCodeScreen`}}),void e(`ErrorScreen`,!1);if(n instanceof u&&n.privyErrorCode===f.DISALLOWED_PLUS_EMAIL)return r({inlineError:{error:n}}),void e(`ConnectOrCreateScreen`,!1);if(n instanceof u&&n.privyErrorCode===f.ACCOUNT_TRANSFER_REQUIRED&&n.data?.data?.nonce)return r({accountTransfer:{nonce:n.data?.data?.nonce,account:B,displayName:n.data?.data?.account?.displayName,linkMethod:z===0?`email`:`sms`,embeddedWalletAddress:n.data?.data?.otherUser?.embeddedWalletAddress}}),void e(`LinkConflictScreen`);M(`Issue verifying code`),P(0)}}},onResend:async()=>{I(30),z===0?await o():await c()},errorMessage:j||void 0,success:k,resendCountdown:F,onInvalidInput:e=>{M(e),P(1)},onClearError:()=>{N===1&&(M(null),P(null))},resetCodeSignal:L})}},M=s.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: auto;
  gap: 16px;
  flex-grow: 1;
  width: 100%;
`,N=s.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  gap: 12px;

  > div:first-child {
    display: flex;
    justify-content: center;
    gap: 0.5rem;
    width: 100%;
    border-radius: var(--privy-border-radius-sm);

    > input {
      border: 1px solid var(--privy-color-foreground-4);
      background: var(--privy-color-background);
      border-radius: var(--privy-border-radius-sm);
      padding: 8px 10px;
      height: 48px;
      width: 40px;
      text-align: center;
      font-size: 18px;
      font-weight: 600;
      color: var(--privy-color-foreground);
      transition: all 0.2s ease;
    }

    > input:focus {
      border: 1px solid var(--privy-color-foreground);
      box-shadow: 0 0 0 1px var(--privy-color-foreground);
    }

    > input:invalid {
      border: 1px solid var(--privy-color-error);
    }

    > input.success {
      border: 1px solid var(--privy-color-border-success);
      background: var(--privy-color-success-bg);
    }

    > input.fail {
      border: 1px solid var(--privy-color-border-error);
      background: var(--privy-color-error-bg);
      animation: shake 180ms;
      animation-iteration-count: 2;
    }
  }

  @keyframes shake {
    0% {
      transform: translate(1px, 0);
    }
    33% {
      transform: translate(-1px, 0);
    }
    67% {
      transform: translate(-1px, 0);
    }
    100% {
      transform: translate(1px, 0);
    }
  }
`,P=s.div`
  line-height: 20px;
  min-height: 20px;
  font-size: 14px;
  font-weight: 400;
  color: ${e=>e.$success?`var(--privy-color-success-dark)`:e.$fail?`var(--privy-color-error-dark)`:`transparent`};
  display: flex;
  justify-content: center;
  width: 100%;
  text-align: center;
`,F=s.div`
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  width: 100%;
  color: var(--privy-color-foreground-2);
`,I=s.div`
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--privy-border-radius-sm);
  padding: 2px 8px;
  gap: 4px;
  background: var(--privy-color-background-2);
  color: var(--privy-color-foreground-2);
`,L=s.span`
  font-weight: 500;
  word-break: break-all;
  color: var(--privy-color-foreground);
`;export{j as AwaitingPasswordlessCodeScreen,j as default,w as AwaitingPasswordlessCodeScreenView};