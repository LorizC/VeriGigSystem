import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{t as a}from"./ExclamationTriangleIcon-ZiQRxogg.js";import{t as i}from"./WalletIcon-l_vH1mX2.js";import{l,o,r,t as c}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{t as u}from"./StackedContainer-B2vaEl56-DYQxC4ug.js";import{t as d}from"./Address-TaaqlHC--B64oJUNK.js";import{A,m,v}from"./user-D5xiIl3N-Te27Fszk.js";import{t as h}from"./capitalizeFirstLetter-DmLYqXsO-DtOXx-2n.js";import{t as g}from"./ExclamationCircleIcon-D4amhTlw.js";var _=t(),p=e(n()),y=e(n(),1),b=p.forwardRef(function({title:e,titleId:n,...t},a){return p.createElement(`svg`,Object.assign({xmlns:`http://www.w3.org/2000/svg`,fill:`none`,viewBox:`0 0 24 24`,strokeWidth:1.5,stroke:`currentColor`,"aria-hidden":`true`,"data-slot":`icon`,ref:a,"aria-labelledby":n},t),e?p.createElement(`title`,{id:n},e):null,p.createElement(`path`,{strokeLinecap:`round`,strokeLinejoin:`round`,d:`M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6`}))}),x=s.span`
  && {
    width: 82px;
    height: 82px;
    border-width: 4px;
    border-style: solid;
    border-color: ${e=>e.color??`var(--privy-color-accent)`};
    border-radius: 50%;
    display: inline-block;
    box-sizing: border-box;
    animation: rotation 1.2s linear infinite;
    transition: border-color 800ms;
  }
`;function S(e){return _.jsxs(`svg`,{xmlns:`http://www.w3.org/2000/svg`,width:`24`,height:`24`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,"stroke-width":`2`,"stroke-linecap":`round`,"stroke-linejoin":`round`,...e,children:[_.jsx(`circle`,{cx:`12`,cy:`12`,r:`10`}),_.jsx(`line`,{x1:`12`,x2:`12`,y1:`8`,y2:`12`}),_.jsx(`line`,{x1:`12`,x2:`12.01`,y1:`16`,y2:`16`})]})}var C=({onTransfer:e,isTransferring:n,transferSuccess:t})=>_.jsx(l,{...t?{success:!0,children:`Success!`}:{warn:!0,loading:n,onClick:e,children:`Transfer and delete account`}}),w=s.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding-bottom: 16px;
`,T=s.div`
  display: flex;
  flex-direction: column;
  && p {
    font-size: 14px;
  }
  width: 100%;
  gap: 16px;
`,E=s.div`
  display: flex;
  cursor: pointer;
  align-items: center;
  width: 100%;
  border: 1px solid var(--privy-color-foreground-4) !important;
  border-radius: var(--privy-border-radius-md);
  padding: 8px 10px;
  font-size: 14px;
  font-weight: 500;
  gap: 8px;
`,D=s(g)`
  position: relative;
  width: ${({$iconSize:e})=>`${e}px`};
  height: ${({$iconSize:e})=>`${e}px`};
  color: var(--privy-color-foreground-3);
  margin-left: auto;
`,O=s(b)`
  position: relative;
  width: 15px;
  height: 15px;
  color: var(--privy-color-foreground-3);
  margin-left: auto;
`,k=s.ol`
  display: flex;
  flex-direction: column;
  font-size: 14px;
  width: 100%;
  text-align: left;
`,f=s.li`
  font-size: 14px;
  list-style-type: auto;
  list-style-position: outside;
  margin-left: 1rem;
  margin-bottom: 0.5rem; /* Adjust the margin as needed */

  &:last-child {
    margin-bottom: 0; /* Remove margin from the last item */
  }
`,j=s.div`
  position: relative;
  width: 60px;
  height: 60px;
  margin: 10px;
  display: flex;
  justify-content: center;
  align-items: center;
`,M=()=>_.jsx(j,{children:_.jsx(D,{$iconSize:60})}),N=({address:e,onClose:n,onRetry:t,onTransfer:a,isTransferring:l,transferSuccess:o})=>{let{defaultChain:s}=m(),u=s.blockExplorers?.default.url??`https://etherscan.io`;return _.jsxs(_.Fragment,{children:[_.jsx(c,{onClose:n,backFn:t}),_.jsxs(w,{children:[_.jsx(M,{}),_.jsxs(T,{children:[_.jsx(`h3`,{children:`Check account assets before transferring`}),_.jsx(`p`,{children:`Before transferring, ensure there are no assets in the other account. Assets in that account will not transfer automatically and may be lost.`}),_.jsxs(k,{children:[_.jsx(`p`,{children:` To check your balance, you can:`}),_.jsx(f,{children:`Log out and log back into the other account, or `}),_.jsxs(f,{children:[`Copy your wallet address and use a`,` `,_.jsx(`u`,{children:_.jsx(`a`,{target:`_blank`,href:u,children:`block explorer`})}),` `,`to see if the account holds any assets.`]})]}),_.jsxs(E,{onClick:()=>navigator.clipboard.writeText(e).catch(console.error),children:[_.jsx(i,{color:`var(--privy-color-foreground)`,strokeWidth:2,height:`28px`,width:`28px`}),_.jsx(d,{address:e,showCopyIcon:!1}),_.jsx(O,{})]}),_.jsx(C,{onTransfer:a,isTransferring:l,transferSuccess:o})]})]}),_.jsx(r,{})]})},P={component:()=>{let{initiateAccountTransfer:e,closePrivyModal:n}=A(),{data:t,navigate:a,lastScreen:i,setModalData:l}=v(),[o,r]=y.useState(void 0),[c,s]=y.useState(!1),[u,d]=y.useState(!1),m=async()=>{try{if(!t?.accountTransfer?.nonce||!t?.accountTransfer?.account)throw Error(`missing account transfer inputs`);d(!0),await e({nonce:t?.accountTransfer?.nonce,account:t?.accountTransfer?.account,accountType:t?.accountTransfer?.linkMethod,externalWalletMetadata:t?.accountTransfer?.externalWalletMetadata,telegramWebAppData:t?.accountTransfer?.telegramWebAppData,telegramAuthResult:t?.accountTransfer?.telegramAuthResult,farcasterEmbeddedAddress:t?.accountTransfer?.farcasterEmbeddedAddress,oAuthUserInfo:t?.accountTransfer?.oAuthUserInfo}),s(!0),d(!1),setTimeout(n,1e3)}catch(e){l({errorModalData:{error:e,previousScreen:i||`LinkConflictScreen`}}),a(`ErrorScreen`,!0)}};return o?_.jsx(N,{address:o,onClose:n,onRetry:()=>r(void 0),onTransfer:m,isTransferring:u,transferSuccess:c}):_.jsx(F,{onClose:n,onInfo:()=>r(t?.accountTransfer?.embeddedWalletAddress),onContinue:()=>r(t?.accountTransfer?.embeddedWalletAddress),onTransfer:m,isTransferring:u,transferSuccess:c,data:t})}},F=({onClose:e,onContinue:n,onInfo:t,onTransfer:i,transferSuccess:s,isTransferring:d,data:A})=>{if(!A?.accountTransfer?.linkMethod||!A?.accountTransfer?.displayName)return;let m={method:A?.accountTransfer?.linkMethod,handle:A?.accountTransfer?.displayName,disclosedAccount:A?.accountTransfer?.embeddedWalletAddress?{type:`wallet`,handle:A?.accountTransfer?.embeddedWalletAddress}:void 0};return _.jsxs(_.Fragment,{children:[_.jsx(c,{closeable:!0}),_.jsxs(w,{children:[_.jsx(u,{children:_.jsxs(`div`,{children:[_.jsx(x,{color:`var(--privy-color-error)`}),_.jsx(a,{height:38,width:38,stroke:`var(--privy-color-error)`})]})}),_.jsxs(T,{children:[_.jsxs(`h3`,{children:[function(e){switch(e){case`sms`:return`Phone number`;case`email`:return`Email address`;case`siwe`:return`Wallet address`;case`siws`:return`Solana wallet address`;case`linkedin`:return`LinkedIn profile`;case`google`:case`apple`:case`discord`:case`github`:case`instagram`:case`spotify`:case`tiktok`:case`line`:case`twitch`:case`twitter`:case`telegram`:case`farcaster`:return`${h(e.replace(`_oauth`,``))} profile`;default:return e.startsWith(`privy:`)?`Cross-app account`:e}}(m.method),` is associated with another account`]}),_.jsxs(`p`,{children:[`Do you want to transfer`,_.jsx(`b`,{children:m.handle?` ${m.handle}`:``}),` to this account instead? This will delete your other account.`]}),_.jsx(I,{onClick:t,disclosedAccount:m.disclosedAccount})]}),_.jsxs(T,{style:{gap:12,marginTop:12},children:[A?.accountTransfer?.embeddedWalletAddress?_.jsx(l,{onClick:n,children:`Continue`}):_.jsx(C,{onTransfer:i,transferSuccess:s,isTransferring:d}),_.jsx(o,{onClick:e,children:`No thanks`})]})]}),_.jsx(r,{})]})};function I({disclosedAccount:e,onClick:n}){return e?_.jsxs(E,{onClick:n,children:[_.jsx(i,{color:`var(--privy-color-foreground)`,strokeWidth:2,height:`28px`,width:`28px`}),_.jsx(d,{address:e.handle,showCopyIcon:!1}),_.jsx(S,{width:15,height:15,color:`var(--privy-color-foreground-3)`,style:{marginLeft:`auto`}})]}):null}export{P as LinkConflictScreen,P as default,F as LinkConflictScreenView};