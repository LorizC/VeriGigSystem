import{o,s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{f}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{t}from"./LinkPasskeyScreen-ChLxj8rW-BEcPWhLa.js";var i=s.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 24px;
  padding-bottom: 24px;
`,a=s.div`
  width: 24px;
  height: 24px;
  display: flex;
  justify-content: center;
  align-items: center;

  svg {
    border-radius: var(--privy-border-radius-sm);
  }
`,e=s.div`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  gap: 8px;
`,r=s.div`
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  padding: 0 16px;
  border-width: 1px !important;
  border-radius: 12px;
  cursor: text;

  &:focus-within {
    border-color: var(--privy-color-accent);
  }
`;s.div`
  font-size: 42px !important;
`;var c=s.input`
  background-color: var(--privy-color-background);
  width: 100%;

  &:focus {
    outline: none !important;
    border: none !important;
    box-shadow: none !important;
  }

  && {
    font-size: 26px;
  }
`,l=s(c)`
  && {
    font-size: 42px;
  }
`;s.button`
  cursor: pointer;
  padding-left: 4px;
`;var u=s.div`
  font-size: 18px;
`,d=s.div`
  font-size: 12px;
  color: var(--privy-color-foreground-3);
  /* we need this container to maintain a static height if there's no content */
  height: 20px;
`;s.div`
  display: flex;
  flex-direction: row;
  line-height: 22px;
  font-size: 16px;
  text-align: center;
  svg {
    margin: auto;
  }
`,s(t)`
  margin-top: 16px;
`;var n=o`
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
`;s(f)`
  border-radius: var(--privy-border-radius-md) !important;
  animation: ${n} 0.3s ease-in-out;
`;var p=s.a`
  && {
    color: var(--privy-color-accent);
  }

  cursor: pointer;
`;export{d as a,r as c,i,c as l,u as n,p as o,l as r,a as s,e as t};