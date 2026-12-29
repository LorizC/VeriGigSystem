import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n as t,t as n}from"./jsx-runtime-ClzDbNfR.js";import{c,s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{Rn as p}from"./call-B_RcJSJA.js";import{P,S,T}from"./prepareFundingModalData-B1p23j6y-DyytFuMS.js";import{A,D,m,y}from"./user-D5xiIl3N-Te27Fszk.js";import{a}from"./start-mfa-enrollment-BTjpZV9q-EkbzSJSY.js";var d=e(t(),1),h=n(),g=e=>{let[t,n]=d.useState(`auto`);return d.useEffect((()=>{let t=new ResizeObserver((e=>{n(e[0]?.contentRect.height??`auto`)}));return e.current&&t.observe(e.current),()=>{e.current&&t.unobserve(e.current)}}),[e.current]),t},_=s.div`
  text-align: left;
  flex-grow: 1;
`,v=s.div`
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  flex-grow: 1;
`,f=s.div`
  display: flex;
  flex-direction: column;
  gap: 8px;

  /* for Internet Explorer, Edge */
  -ms-overflow-style: none;

  /* for Firefox */
  scrollbar-width: none;

  /* for Chrome, Safari, and Opera */
  &::-webkit-scrollbar {
    display: none;
  }
`,b=s(f)`
  ${e=>e.$colorScheme===`light`?`background: linear-gradient(var(--privy-color-background), var(--privy-color-background) 70%) bottom, linear-gradient(rgba(0, 0, 0, 0) 20%, rgba(0, 0, 0, 0.06)) bottom;`:e.$colorScheme===`dark`?`background: linear-gradient(var(--privy-color-background), var(--privy-color-background) 70%) bottom, linear-gradient(rgba(255, 255, 255, 0) 20%, rgba(255, 255, 255, 0.06)) bottom;`:void 0}

  background-repeat: no-repeat;
  background-size:
    100% 32px,
    100% 16px;
  background-attachment: local, scroll;
  max-height: 400px;
  overflow-y: auto;
  scrollbar-width: none;
  padding: 3px;
`,x=c`
  && {
    width: 100%;
    font-size: 16px;
    line-height: 24px;
    min-height: 56px;

    /* Tablet and Up */
    @media (min-width: 440px) {
      font-size: 14px;
    }

    display: flex;
    gap: 12px;
    align-items: center;
    color: var(--privy-color-foreground);

    padding: 10px 12px;
    border: 1px solid var(--privy-color-foreground-4) !important;
    border-radius: var(--privy-border-radius-md);
    transition: background-color 200ms ease;

    cursor: pointer;

    &:hover {
      background-color: var(--privy-color-background-2);
    }

    &:disabled {
      cursor: pointer;
      background-color: var(--privy-color-background-2);
    }
  }
`,i=s.div`
  text-align: center;
  font-size: 14px;
  margin-bottom: 24px;
`,C=s.button.attrs({className:`login-method-button`})`
  ${x}
`;s.a`
  ${x}
`;var w=s.div`
  width: 32px;
  height: 32px;
  border-radius: ${e=>e.$fullSize?`0`:`4px`};
  background: ${e=>e.$fullSize?`transparent`:`var(--privy-color-background-2)`};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  svg {
    width: ${e=>e.$fullSize?`32px`:`18px`};
    height: ${e=>e.$fullSize?`32px`:`18px`};
    color: ${e=>e.$fullSize?`inherit`:`var(--privy-color-icon-muted)`};
  }
`,r=s.div`
  width: 100%;
  height: 100%;
  min-height: inherit;
  display: flex;
  flex-direction: column;
  ${e=>e.$if?`display: none;`:``}
`,E=s.div`
  width: 100%;
  height: 100%;
  padding: ${e=>e.$withPadding?`64px 0px`:`0px`};
`,u=s.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin-bottom: 32px;
  gap: 12px;
  & h3 {
    font-size: 18px;
    font-style: normal;
    font-weight: 600;
    line-height: 24px;
  }
  & p {
    max-width: 300px;
    font-size: 14px;
    font-style: normal;
    font-weight: 400;
    line-height: 20px;
  }
`;async function O(e,t,n){if(!t.shouldEnforceDefaultChainOnConnect)return;let c=Number(e.chainId.replace(`eip155:`,``));if(!t.chains.find((e=>e.id===c))&&(e.connectorType!==`wallet_connect_v2`||e.walletClientType!==`metamask`)){n?.();try{await e.switchChain(t.defaultChain.id),e.chainId=P(p(t.defaultChain.id))}catch{T.warn(`Unable to switch to default chain after connect`,{chainId:t.defaultChain.id})}}}var k=d.createContext({}),l=({children:e})=>{let t=m(),[n,c]=d.useState({});return a(`login`,{onComplete:({loginAccount:e})=>{e&&e.type!==`passkey`&&e.type!==`cross_app`&&(e.type!==`wallet`||e.walletClientType!==`privy`)&&(S.put(j(t.id),e.type),e.type===`wallet`?(S.put(M(t.id),e.walletClientType),S.put(N(t.id),e.chainType),c({accountType:e.type,walletClientType:e.walletClientType,chainType:e.chainType})):(S.del(M(t.id)),S.del(N(t.id)),c({accountType:e.type})))}}),d.useEffect((()=>{if(!t.id)return;let e=S.get(j(t.id)),n=S.get(M(t.id)),s=S.get(N(t.id));e&&c(e===`wallet`?{accountType:e,walletClientType:n,chainType:s}:{accountType:e})}),[t.id]),h.jsx(k.Provider,{value:n,children:e})},j=e=>`privy:${e}:recent-login-method`,M=e=>`privy:${e}:recent-login-wallet-client`,N=e=>`privy:${e}:recent-login-chain-type`,o=()=>d.useContext(k),F=e=>{a(`fundWallet`,e);let{fundWallet:t}=A();return{fundWallet:({address:e,options:n})=>t(e,n)}};function I(e){let{login:t}=d.useContext(y);return a(`login`,e),{login:t}}function L(e){let{logout:t}=d.useContext(y);return a(`logout`,e),{logout:t}}var R=D((()=>({isModalOpen:!1,resolvers:null})));D((()=>({})));var z=({address:e,client:t,appId:n})=>{let c=`${t}:${e}`;n&&S.put(B(n),c),R.setState({wallet:c})},B=e=>`privy:${e}:active-wallet-connection`;export{g as _,I as a,E as c,l as d,v as f,z as g,C as h,O as i,o as l,F as m,u as n,L as o,f as p,b as r,w as s,_ as t,r as u,i as v};