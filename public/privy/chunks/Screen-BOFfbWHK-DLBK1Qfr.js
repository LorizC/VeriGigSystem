import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n as t,t as a}from"./jsx-runtime-ClzDbNfR.js";import{n,s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{r,t as o}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{t as i}from"./index-CWARkn2w-DaYyDrtQ.js";var c=a(),l=e(t(),1),u=s.div`
  /* spacing tokens */
  --screen-space: 16px; /* base 1x = 16 */
  --screen-space-lg: calc(var(--screen-space) * 1.5); /* 24px */

  position: relative;
  overflow: hidden;
  margin: 0 calc(-1 * var(--screen-space)); /* extends over modal padding */
  height: 100%;
  border-radius: var(--privy-border-radius-lg);
`,d=s.div`
  display: flex;
  flex-direction: column;
  gap: calc(var(--screen-space) * 1.5);
  width: 100%;
  background: var(--privy-color-background);
  padding: 0 var(--screen-space-lg) var(--screen-space);
  height: 100%;
  border-radius: var(--privy-border-radius-lg);
`,f=s.div`
  position: relative;
  display: flex;
  flex-direction: column;
`,p=s(o)`
  margin: 0 -8px;
`,m=s.div`
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;

  /* Enable scrolling */
  overflow-y: auto;

  /* Hide scrollbar but keep functionality when scrollable */
  /* Add padding for focus outline space, offset with negative margin */
  padding: 3px;
  margin: -3px;

  &::-webkit-scrollbar {
    display: none;
  }
  scrollbar-gutter: stable both-edges;
  scrollbar-width: none;
  -ms-overflow-style: none;

  /* Gradient effect for scroll indication */
  ${({$colorScheme:e})=>e===`light`?`background: linear-gradient(var(--privy-color-background), var(--privy-color-background) 70%) bottom, linear-gradient(rgba(0, 0, 0, 0) 20%, rgba(0, 0, 0, 0.06)) bottom;`:e===`dark`?`background: linear-gradient(var(--privy-color-background), var(--privy-color-background) 70%) bottom, linear-gradient(rgba(255, 255, 255, 0) 20%, rgba(255, 255, 255, 0.06)) bottom;`:void 0}

  background-repeat: no-repeat;
  background-size:
    100% 32px,
    100% 16px;
  background-attachment: local, scroll;
`,h=s.div`
  display: flex;
  flex-direction: column;
  gap: var(--screen-space-lg);
  margin-top: 1.5rem;
`,g=s.div`
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--screen-space);
`,_=s.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`,v=s.h3`
  && {
    font-size: 20px;
    line-height: 32px;
    font-weight: 500;
    color: var(--privy-color-foreground);
    margin: 0;
  }
`,y=s.p`
  && {
    margin: 0;
    font-size: 16px;
    font-weight: 300;
    line-height: 24px;
    color: var(--privy-color-foreground);
  }
`,b=s.div`
  background: ${({$variant:e})=>{switch(e){case`success`:return`var(--privy-color-success-bg)`;case`warning`:return`var(--privy-color-warn)`;case`error`:return`var(--privy-color-error-bg)`;case`loading`:case`logo`:return`transparent`;default:return`var(--privy-color-background-2)`}}};

  border-radius: 50%;
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
`,x=s.div`
  display: flex;
  align-items: center;
  justify-content: center;

  img,
  svg {
    max-height: 90px;
    max-width: 180px;
  }
`,S=s.div`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 82px;

  > div {
    position: relative;
  }

  > div > :first-child {
    position: relative;
  }

  > div > :last-child {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
  }
`,C=({children:e,...t})=>c.jsx(u,{children:c.jsx(d,{...t,children:e})}),w=s.div`
  position: absolute;
  top: 0;
  left: calc(-1 * var(--screen-space-lg));
  width: calc(100% + calc(var(--screen-space-lg) * 2));
  height: 4px;
  background: var(--privy-color-background-2);
  border-top-left-radius: inherit;
  border-top-right-radius: inherit;
  overflow: hidden;
`,T=s(r)`
  padding: 0;
  && a {
    padding: 0;
    color: var(--privy-color-foreground-3);
  }
`,E=s.div`
  height: 100%;
  width: ${({pct:e})=>e}%;
  background: var(--privy-color-foreground-3);
  border-radius: 2px;
  transition: width 300ms ease-in-out;
`,D=({step:e})=>e?c.jsx(w,{children:c.jsx(E,{pct:Math.min(100,e.current/e.total*100)})}):null;C.Header=({title:e,subtitle:t,icon:a,iconVariant:n,iconLoadingStatus:s,showBack:r,onBack:o,showInfo:i,onInfo:l,showClose:u,onClose:d,step:m,headerTitle:h,eyebrow:g,..._})=>c.jsxs(f,{..._,children:[c.jsx(p,{backFn:r?o:void 0,infoFn:i?l:void 0,onClose:d,title:h,eyebrow:g,closeable:u}),c.jsx(C.Title,{title:e,subtitle:t,icon:a,iconVariant:n,iconLoadingStatus:s}),m&&c.jsx(D,{step:m})]}),C.Title=({title:e,subtitle:t,icon:a,iconVariant:n,iconLoadingStatus:s})=>a||n||e||t?c.jsxs(g,{children:[a||n?c.jsx(C.Icon,{icon:a,variant:n,loadingStatus:s}):null,!(!e&&!t)&&c.jsxs(_,{children:[e&&c.jsx(v,{children:e}),t&&c.jsx(y,{children:t})]})]}):null,(C.Body=l.forwardRef((({children:e,...t},a)=>c.jsx(m,{ref:a,...t,children:e})))).displayName=`Screen.Body`,C.Footer=({children:e,...t})=>c.jsx(h,{id:`privy-content-footer-container`,...t,children:e}),C.Actions=({children:e,...t})=>c.jsx(O,{...t,children:e}),C.HelpText=({children:e,...t})=>c.jsx(k,{...t,children:e}),C.FooterText=({children:e,...t})=>c.jsx(A,{...t,children:e}),C.Watermark=()=>c.jsx(T,{}),C.Icon=({icon:e,variant:t=`subtle`,loadingStatus:a})=>t===`logo`&&e?c.jsx(x,typeof e==`string`?{children:c.jsx(`img`,{src:e,alt:``})}:l.isValidElement(e)?{children:e}:{children:l.createElement(e)}):t===`loading`?e?c.jsx(S,{children:c.jsxs(`div`,{style:{display:`flex`,alignItems:`center`,justifyContent:`center`},children:[c.jsx(n,{success:a?.success,fail:a?.fail}),typeof e==`string`?c.jsx(`span`,{style:{background:`url('${e}') 0 0 / contain`,height:`38px`,width:`38px`,borderRadius:`6px`,margin:`auto`,backgroundSize:`contain`}}):l.isValidElement(e)?l.cloneElement(e,{style:{width:`38px`,height:`38px`}}):l.createElement(e,{style:{width:`38px`,height:`38px`}})]})}):c.jsx(b,{$variant:t,children:c.jsx(i,{size:`64px`})}):c.jsx(b,{$variant:t,children:e&&(typeof e==`string`?c.jsx(`img`,{src:e,alt:``,style:{width:`32px`,height:`32px`,borderRadius:`6px`}}):l.isValidElement(e)?e:l.createElement(e,{width:32,height:32,stroke:(()=>{switch(t){case`success`:return`var(--privy-color-icon-success)`;case`warning`:return`var(--privy-color-icon-warning)`;case`error`:return`var(--privy-color-icon-error)`;default:return`var(--privy-color-icon-muted)`}})(),strokeWidth:2}))});var O=s.div`
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: calc(var(--screen-space) / 2);
`,k=s.div`
  && {
    margin: 0;
    width: 100%;
    text-align: center;
    color: var(--privy-color-foreground-2);
    font-size: 13px;
    line-height: 20px;

    & a {
      text-decoration: underline;
    }
  }
`,A=s.div`
  && {
    margin-top: -1rem;
    width: 100%;
    text-align: center;
    color: var(--privy-color-foreground-2);
    font-size: 0.6875rem; /* 11px */
    line-height: 1rem; /* 16px */
  }
`;export{C as i,d as n,g as r,u as t};