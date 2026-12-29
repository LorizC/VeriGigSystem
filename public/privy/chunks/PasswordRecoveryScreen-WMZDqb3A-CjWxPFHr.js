import{o}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{t as _}from"./ShieldCheckIcon-BmwYZcR-.js";import{c,s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{A,S,a,v}from"./user-D5xiIl3N-Te27Fszk.js";import{l}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{a as d}from"./Layouts-CaU-iybi-BHrbNl27.js";import{a as f,h,i,p,s as g}from"./shared-DHCXBpBN-BX2MKEzS.js";import{r}from"../wallet.js";import{p as u}from"./errors-DfUuyeiY-dGvyZra6.js";import{i as y}from"./Screen-BOFfbWHK-DLBK1Qfr.js";var b=t(),x=o(n(),1),m={component:()=>{let[o,n]=x.useState(!0),{authenticated:t,user:c}=S(),{walletProxy:s,closePrivyModal:l,createAnalyticsEvent:m,client:E}=A(),{navigate:D,data:O,onUserCloseViaDialogOrKeybindRef:k}=v(),[e,j]=x.useState(void 0),[M,N]=x.useState(``),[P,F]=x.useState(!1),{entropyId:I,entropyIdVerifier:L,onCompleteNavigateTo:R,onSuccess:z,onFailure:B}=O.recoverWallet,V=(o=`User exited before their wallet could be recovered`)=>{l({shouldCallAuthOnSuccess:!1}),B(typeof o==`string`?new u(o):o)};return k.current=V,x.useEffect((()=>{if(!t)return V(`User must be authenticated and have a Privy wallet before it can be recovered`)}),[t]),b.jsxs(y,{children:[b.jsx(y.Header,{icon:_,title:`Enter your password`,subtitle:`Please provision your account on this new device. To continue, enter your recovery password.`,showClose:!0,onClose:V}),b.jsx(y.Body,{children:b.jsx(C,{children:b.jsxs(`div`,{children:[b.jsxs(i,{children:[b.jsx(f,{type:o?`password`:`text`,onChange:o=>(o=>{o&&j(o)})(o.target.value),disabled:P,style:{paddingRight:`2.3rem`}}),b.jsx(h,{style:{right:`0.75rem`},children:o?b.jsx(p,{onClick:()=>n(!1)}):b.jsx(g,{onClick:()=>n(!0)})})]}),!!M&&b.jsx(w,{children:M})]})})}),b.jsxs(y.Footer,{children:[b.jsx(y.HelpText,{children:b.jsxs(d,{children:[b.jsx(`h4`,{children:`Why is this necessary?`}),b.jsx(`p`,{children:`You previously set a password for this wallet. This helps ensure only you can access it`})]})}),b.jsx(y.Actions,{children:b.jsx(T,{loading:P||!s,disabled:!e,onClick:async()=>{F(!0);let o=await E.getAccessToken(),n=a(c,I);if(!o||!n||e===null)return V(`User must be authenticated and have a Privy wallet before it can be recovered`);try{m({eventName:`embedded_wallet_recovery_started`,payload:{walletAddress:n.address}}),await s?.recover({accessToken:o,entropyId:I,entropyIdVerifier:L,recoveryPassword:e}),N(``),R?D(R):l({shouldCallAuthOnSuccess:!1}),z?.(n),m({eventName:`embedded_wallet_recovery_completed`,payload:{walletAddress:n.address}})}catch(o){r(o)?N(`Invalid recovery password, please try again.`):N(`An error has occurred, please try again.`)}finally{F(!1)}},$hideAnimations:!I&&P,children:`Recover your account`})}),b.jsx(y.Watermark,{})]})]})}},C=s.div`
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
`,w=s.div`
  line-height: 20px;
  height: 20px;
  font-size: 13px;
  color: var(--privy-color-error);
  text-align: left;
  margin-top: 0.5rem;
`,T=s(l)`
  ${({$hideAnimations:o})=>o&&c`
      && {
        /* Remove animations because the recoverWallet task on the iframe partially
           blocks the renderer, so the animation stutters and doesn't look good */
        transition: none;
      }
    `}
`;export{m as PasswordRecoveryScreen,m as default};