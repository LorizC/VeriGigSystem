import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{r}from"./esm-BoLU-Ml9.js";import{t as h}from"./createLucideIcon-yeVbyo-j.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{Hn as o,Zn as a}from"./call-B_RcJSJA.js";import{H as c,W as l,s as u}from"./esm-33hHX0ax.js";import{t as d}from"./CopyToClipboard-i_OQSBJr-C5tu5hOu.js";import{r as f}from"./Layouts-CaU-iybi-BHrbNl27.js";import{n as p,t as m}from"./JsonTree-BHzNC-ic-CQHxl4Mt.js";import{i,v}from"./use-sign-transaction-internal-Do7HsQhw-BHEQWEb1.js";import{A,S,U as y,ot as b,v as x}from"./user-D5xiIl3N-Te27Fszk.js";import{t as g}from"./ScreenLayout-KqUZAt8c-CXB1pp8L.js";var C=h(`square-pen`,[[`path`,{d:`M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7`,key:`1m0v6g`}],[`path`,{d:`M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z`,key:`ohrbg2`}]]),w=t(),T=e(n(),1),E=s.img`
  && {
    height: ${e=>e.size===`sm`?`65px`:`140px`};
    width: ${e=>e.size===`sm`?`65px`:`140px`};
    border-radius: 16px;
    margin-bottom: 12px;
  }
`,D=e=>{if(!a(e))return e;try{let n=o(e);return n.includes(`�`)?e:n}catch{return e}},O=e=>{try{let n=r.decode(e),t=new TextDecoder().decode(n);return t.includes(`�`)?e:t}catch{return e}},k=e=>{let{types:n,primaryType:t,...r}=e.typedData;return w.jsxs(w.Fragment,{children:[w.jsx(P,{data:r}),w.jsx(d,{text:(h=e.typedData,JSON.stringify(h,null,2)),itemName:`full payload to clipboard`}),` `]});var h},_=({method:e,messageData:n,copy:t,iconUrl:r,isLoading:h,success:s,walletProxyIsLoading:o,errorMessage:a,isCancellable:c,onSign:l,onCancel:u,onClose:d})=>w.jsx(g,{title:t.title,subtitle:t.description,showClose:!0,onClose:d,icon:C,iconVariant:`subtle`,helpText:a?w.jsx(N,{children:a}):void 0,primaryCta:{label:t.buttonText,onClick:l,disabled:h||s||o,loading:h},secondaryCta:c?{label:`Not now`,onClick:u,disabled:h||s||o}:void 0,watermark:!0,children:w.jsxs(f,{children:[r?w.jsx(E,{style:{alignSelf:`center`},size:`sm`,src:r,alt:`app image`}):null,w.jsxs(M,{children:[e===`personal_sign`&&w.jsx(F,{children:D(n)}),e===`eth_signTypedData_v4`&&w.jsx(k,{typedData:n}),e===`solana_signMessage`&&w.jsx(F,{children:O(n)})]})]})}),j={component:()=>{let{authenticated:e}=S(),{initializeWalletProxy:n,closePrivyModal:t}=A(),{navigate:r,data:h,onUserCloseViaDialogOrKeybindRef:s}=x(),[o,a]=T.useState(!0),[d,f]=T.useState(``),[p,m]=T.useState(),[g,C]=T.useState(null),[E,D]=T.useState(!1);T.useEffect((()=>{e||r(`LandingScreen`)}),[e]),T.useEffect((()=>{n(b).then((e=>{a(!1),e||(f(`An error has occurred, please try again.`),m(new v(new i(d,u.E32603_DEFAULT_INTERNAL_ERROR.eipCode))))}))}),[]);let{method:O,data:k,confirmAndSign:j,onSuccess:M,onFailure:N,uiOptions:P}=h.signMessage,F={title:P?.title||`Sign message`,description:P?.description||`Signing this message will not cost you any fees.`,buttonText:P?.buttonText||`Sign and continue`},I=e=>{e?M(e):N(p||new v(new i(`The user rejected the request.`,u.E4001_USER_REJECTED_REQUEST.eipCode))),t({shouldCallAuthOnSuccess:!1}),setTimeout((()=>{C(null),f(``),m(void 0)}),200)};return s.current=()=>{I(g)},w.jsx(_,{method:O,messageData:k,copy:F,iconUrl:P?.iconUrl&&typeof P.iconUrl==`string`?P.iconUrl:void 0,isLoading:E,success:g!==null,walletProxyIsLoading:o,errorMessage:d,isCancellable:P?.isCancellable,onSign:async()=>{D(!0),f(``);try{let e=await j();C(e),D(!1),setTimeout((()=>{I(e)}),y)}catch(e){console.error(e);let n=e instanceof c&&e.code===l.MISSING_MFA_ENROLLMENT?e.message:`An error has occurred, please try again.`;f(n),m(new v(new i(n,u.E32603_DEFAULT_INTERNAL_ERROR.eipCode))),D(!1)}},onCancel:()=>I(null),onClose:()=>I(g)})}},M=s.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
`,N=s.p`
  && {
    margin: 0;
    width: 100%;
    text-align: center;
    color: var(--privy-color-error-dark);
    font-size: 14px;
    line-height: 22px;
  }
`,P=s(m)`
  margin-top: 0;
`,F=s(p)`
  margin-top: 0;
`;export{j as SignRequestScreen,j as default,_ as SignRequestView};