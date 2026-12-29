import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n as t,t as n}from"./jsx-runtime-ClzDbNfR.js";import{_ as f}from"./esm-33hHX0ax.js";import{t as u}from"./esm-CG_aiq74.js";import{S,v}from"./user-D5xiIl3N-Te27Fszk.js";import{t as c}from"./lib-rWjn9wCI.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{t as l}from"./CopyableText-CQapvaMr-Bov7JEfK.js";import{i,n as d,r,t as p}from"./SelectSourceAsset-0U2W8FmN-CU5bFZbz.js";import{t as m}from"./ScreenLayout-KqUZAt8c-CXB1pp8L.js";import{t as h}from"./circle-x-BadrBWjQ.js";import{t as g}from"./hourglass-CKtXW3RF.js";import{t as _}from"./createLucideIcon-yeVbyo-j.js";import{t as o}from"./check-iRIQZVvA.js";import{t as y}from"./InfoBanner-Cb3p1z12-DYygHKEg.js";var b=_(`user-check`,[[`path`,{d:`m16 11 2 2 4-4`,key:`9rsbq5`}],[`path`,{d:`M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2`,key:`1yyitq`}],[`circle`,{cx:`9`,cy:`7`,r:`4`,key:`nufk8`}]]),x=n(),a=e(t(),1),C=e(c(),1),w=e=>{try{return e.location.origin}catch{}},T=({data:e,onClose:t})=>x.jsx(m,{showClose:!0,onClose:t,title:`Initiate bank transfer`,subtitle:`Use the details below to complete a bank transfer from your bank.`,primaryCta:{label:`Done`,onClick:t},watermark:!1,footerText:`Exchange rates and fees are set when you authorize and determine the amount you receive. You'll see the applicable rates and fees for your transaction separately`,children:x.jsx(E,{children:(r[e.deposit_instructions.asset]||[]).map((([t,n],f)=>{let u=e.deposit_instructions[t];if(!u||Array.isArray(u))return null;let S=t===`asset`?u.toUpperCase():u,v=S.length>100?`${S.slice(0,9)}...${S.slice(-9)}`:S;return x.jsxs(D,{children:[x.jsx(O,{children:n}),x.jsx(l,{value:S,includeChildren:C.isMobile,children:x.jsx(k,{children:v})})]},f)}))})}),E=s.ol`
  border-color: var(--privy-color-border-default);
  border-width: 1px;
  border-radius: var(--privy-border-radius-mdlg);
  border-style: solid;
  display: flex;
  flex-direction: column;

  && {
    padding: 0 1rem;
  }
`,D=s.li`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 0;

  &:not(:first-of-type) {
    border-top: 1px solid var(--privy-color-border-default);
  }

  & > {
    :nth-child(1) {
      flex-basis: 30%;
    }

    :nth-child(2) {
      flex-basis: 60%;
    }
  }
`,O=s.span`
  color: var(--privy-color-foreground);
  font-kerning: none;
  font-variant-numeric: lining-nums proportional-nums;
  font-feature-settings: 'calt' off;

  /* text-xs/font-regular */
  font-size: 0.75rem;
  font-style: normal;
  font-weight: 400;
  line-height: 1.125rem; /* 150% */

  text-align: left;
  flex-shrink: 0;
`,k=s.span`
  color: var(--privy-color-foreground);
  font-kerning: none;
  font-feature-settings: 'calt' off;

  /* text-sm/font-medium */
  font-size: 0.875rem;
  font-style: normal;
  font-weight: 500;
  line-height: 1.375rem; /* 157.143% */

  text-align: right;
  word-break: break-all;
`,A=({onClose:e})=>x.jsx(m,{showClose:!0,onClose:e,icon:h,iconVariant:`error`,title:`Something went wrong`,subtitle:`We couldn't complete account setup. This isn't caused by anything you did.`,primaryCta:{label:`Close`,onClick:e},watermark:!0}),j=({onClose:e,reason:t})=>{let n=t?t.charAt(0).toLowerCase()+t.slice(1):void 0;return x.jsx(m,{showClose:!0,onClose:e,icon:h,iconVariant:`error`,title:`Identity verification failed`,subtitle:n?`We can't complete identity verification because ${n}. Please try again or contact support for assistance.`:`We couldn't verify your identity. Please try again or contact support for assistance.`,primaryCta:{label:`Close`,onClick:e},watermark:!0})},M=({onClose:e,email:t})=>x.jsx(m,{showClose:!0,onClose:e,icon:g,title:`Identity verification in progress`,subtitle:`We're waiting for Persona to approve your identity verification. This usually takes a few minutes, but may take up to 24 hours.`,primaryCta:{label:`Done`,onClick:e},watermark:!0,children:x.jsxs(y,{theme:`light`,children:[`You'll receive an email at `,t,` once approved with instructions for completing your deposit.`]})}),N=({onClose:e,onAcceptTerms:t,isLoading:n})=>x.jsx(m,{showClose:!0,onClose:e,icon:b,title:`Verify your identity to continue`,subtitle:`Finish verification with Persona — it takes just a few minutes and requires a government ID.`,helpText:x.jsxs(x.Fragment,{children:[`This app uses Bridge to securely connect accounts and move funds. By clicking "Accept," you agree to Bridge's`,` `,x.jsx(`a`,{href:`https://www.bridge.xyz/legal`,target:`_blank`,rel:`noopener noreferrer`,children:`Terms of Service`}),` `,`and`,` `,x.jsx(`a`,{href:`https://www.bridge.xyz/legal/row-privacy-policy/bridge-building-limited`,target:`_blank`,rel:`noopener noreferrer`,children:`Privacy Policy`}),`.`]}),primaryCta:{label:`Accept and continue`,onClick:t,loading:n},watermark:!0}),P=({onClose:e})=>x.jsx(m,{showClose:!0,onClose:e,icon:o,iconVariant:`success`,title:`Identity verified successfully`,subtitle:`We've successfully verified your identity. Now initiate a bank transfer to view instructions.`,primaryCta:{label:`Initiate bank transfer`,onClick:()=>{},loading:!0},watermark:!0}),F=({opts:e,onClose:t,onBack:n,onEditSourceAsset:f,onSelectAmount:u,isLoading:S})=>x.jsxs(m,{showClose:!0,onClose:t,showBack:!!n,onBack:n,headerTitle:`Buy ${e.destination.asset.toLocaleUpperCase()}`,primaryCta:{label:`Continue`,onClick:u,loading:S},watermark:!0,children:[x.jsx(i,{currency:e.source.selectedAsset,inputMode:`decimal`,autoFocus:!0}),x.jsx(d,{selectedAsset:e.source.selectedAsset,onEditSourceAsset:f})]}),I=({onClose:e,onBack:t,onAcceptTerms:n,onSelectAmount:f,onSelectSource:u,onEditSourceAsset:S,opts:v,state:c,email:s,isLoading:l})=>c.status===`select-amount`?x.jsx(F,{onClose:e,onBack:t,onSelectAmount:f,onEditSourceAsset:S,opts:v,isLoading:l}):c.status===`select-source-asset`?x.jsx(p,{onSelectSource:u,opts:v,isLoading:l}):c.status===`kyc-prompt`?x.jsx(N,{onClose:e,onAcceptTerms:n,opts:v,isLoading:l}):c.status===`kyc-incomplete`?x.jsx(M,{onClose:e,email:s}):c.status===`kyc-success`?x.jsx(P,{onClose:e}):c.status===`kyc-error`?x.jsx(j,{onClose:e,reason:c.reason}):c.status===`account-details`?x.jsx(T,{onClose:e,data:c.data}):c.status===`create-customer-error`||c.status===`get-customer-error`?x.jsx(A,{onClose:e}):null,L=new Set([`select-amount`,`select-source-asset`,`kyc-prompt`,`kyc-success`]),R={component:()=>{let{user:e}=S(),{data:t,onUserCloseViaDialogOrKeybindRef:n}=v();if(!t?.FundWithBankDepositScreen)throw Error(`Missing data`);let{onSuccess:c,onFailure:s,onBack:l,opts:i,createOrUpdateCustomer:d,getCustomer:r,getOrCreateVirtualAccount:p}=t.FundWithBankDepositScreen,[m,h]=a.useState(i),[g,_]=a.useState({status:`select-amount`}),[o,y]=a.useState(null),[b,C]=a.useState(!1),T=a.useRef(null),E=a.useCallback((async()=>{let e;C(!0),y(null);try{e=await r({kycRedirectUrl:window.location.origin})}catch(e){if(!e||typeof e!=`object`||!(`status`in e)||e.status!==404)return _({status:`get-customer-error`}),y(e),void C(!1)}if(!e)try{e=await d({hasAcceptedTerms:!1,kycRedirectUrl:window.location.origin})}catch(e){_({status:`create-customer-error`}),y(e),C(!1);return}if(!e)return _({status:`create-customer-error`}),y(Error(`Unable to create customer`)),void C(!1);if(e.status===`not_started`&&e.kyc_url)return _({status:`kyc-prompt`,kycUrl:e.kyc_url}),void C(!1);if(e.status===`not_started`)return _({status:`get-customer-error`}),y(Error(`Unexpected user state`)),void C(!1);if(e.status===`rejected`)return _({status:`kyc-error`,reason:e.rejection_reasons?.[0]?.reason}),y(Error(`User KYC rejected.`)),void C(!1);if(e.status===`incomplete`)return _({status:`kyc-incomplete`}),void C(!1);if(e.status!==`active`)return _({status:`get-customer-error`}),y(Error(`Unexpected user state`)),void C(!1);e.status;try{let e=await p({destination:m.destination,provider:m.provider,source:{asset:m.source.selectedAsset}});_({status:`account-details`,data:e})}catch(e){_({status:`create-customer-error`}),y(e),C(!1)}}),[m]),D=a.useCallback((async()=>{if(y(null),C(!0),g.status!==`kyc-prompt`)return y(Error(`Unexpected state`)),void C(!1);let e=u({location:g.kycUrl});try{await d({hasAcceptedTerms:!0})}catch(t){e&&!e.closed&&e.close(),_({status:`create-customer-error`}),y(t),C(!1);return}if(!e)return y(Error(`Unable to begin kyc flow.`)),C(!1),void _({status:`create-customer-error`});T.current=new AbortController;let t=await(async(e,t)=>{let n=await f({operation:async()=>({done:w(e)===window.location.origin,closed:e.closed}),until:({done:e,closed:t})=>e||t,delay:0,interval:500,attempts:360,signal:t});return n.status===`aborted`?(e.close(),{status:`aborted`}):n.status===`max_attempts`?{status:`timeout`}:n.result.done?(e.close(),{status:`redirected`}):{status:`closed`}})(e,T.current.signal);if(t.status===`aborted`)return;if(t.status===`closed`)return void C(!1);t.status;let n=await f({operation:()=>r({}),until:e=>e.status===`active`||e.status===`rejected`,delay:0,interval:2e3,attempts:60,signal:T.current.signal});if(n.status!==`aborted`){if(n.status===`max_attempts`)return _({status:`kyc-incomplete`}),void C(!1);if(n.status,n.result.status===`rejected`)return _({status:`kyc-error`,reason:n.result.rejection_reasons?.[0]?.reason}),y(Error(`User KYC rejected.`)),void C(!1);if(n.result.status!==`active`)return _({status:`kyc-incomplete`}),void C(!1);e.closed||e.close(),n.result.status;try{_({status:`kyc-success`});let e=await p({destination:m.destination,provider:m.provider,source:{asset:m.source.selectedAsset}});_({status:`account-details`,data:e})}catch(e){_({status:`create-customer-error`}),y(e)}finally{C(!1)}}}),[_,y,C,d,p,g,m,T]),O=a.useCallback((e=>{_({status:`select-amount`}),h({...m,source:{...m.source,selectedAsset:e}})}),[_,h]),k=a.useCallback((()=>{_({status:`select-source-asset`})}),[_]),A=a.useCallback((async()=>{T.current?.abort(),(({opts:e,status:t})=>!(!e.rejectOnEarlyExit&&!e.showBackButton)&&L.has(t))({opts:m,status:g.status})?s(Error(`User cancelled funding`)):o?s(o):await c()}),[o,T,s,c,m,g.status]);return a.useEffect((()=>(n.current=A,()=>{n.current===A&&(n.current=null)})),[A,n]),x.jsx(I,{onClose:A,onBack:l,opts:m,state:g,isLoading:b,email:e.email.address,onAcceptTerms:D,onSelectAmount:E,onSelectSource:O,onEditSourceAsset:k})}};export{R as FundWithBankDepositScreen,R as default};