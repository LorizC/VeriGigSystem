import{t}from"./jsx-runtime-ClzDbNfR.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{t as c}from"./formatUnits-BJJR221N.js";import{i,o,r,t as a}from"./ethers-C0vH6w6I-D2c3ahtr.js";import{t as e}from"./getFormattedUsdFromLamports-De3U9GlO-Gx4_wxON.js";import{n}from"./transaction-BNTP-bFm-BOMjQKmY.js";import{d}from"./prepareFundingModalData-B1p23j6y-DyytFuMS.js";var u=t(),l=({weiQuantities:t,tokenPrice:s,tokenSymbol:c})=>{let r=i(t),e=s?o(r,s):void 0,n=a(r,c);return u.jsx(m,{children:e||n})},f=({weiQuantities:t,tokenPrice:s,tokenSymbol:c})=>{let r=i(t),e=s?o(r,s):void 0,n=a(r,c);return u.jsx(m,{children:e?u.jsxs(u.Fragment,{children:[u.jsx(h,{children:`USD`}),e===`<$0.01`?u.jsxs(_,{children:[u.jsx(g,{children:`<`}),`$0.01`]}):e]}):n})},p=({quantities:t,tokenPrice:s,tokenSymbol:i=`SOL`,tokenDecimals:o=9})=>{let r=t.reduce(((t,s)=>t+s),0n),a=s&&i===`SOL`&&o===9?e(r,s):void 0,d=i===`SOL`&&o===9?n(r):`${c(r,o)} ${i}`;return u.jsx(m,{children:a?u.jsx(u.Fragment,{children:a===`<$0.01`?u.jsxs(_,{children:[u.jsx(g,{children:`<`}),`$0.01`]}):a}):d})},m=s.span`
  font-size: 14px;
  line-height: 140%;
  display: flex;
  gap: 4px;
  align-items: center;
`,h=s.span`
  font-size: 12px;
  line-height: 12px;
  color: var(--privy-color-foreground-3);
`,g=s.span`
  font-size: 10px;
`,_=s.span`
  display: flex;
  align-items: center;
`,v=t=>u.jsx(y,{href:t.chainType===`ethereum`?r(t.chainId,t.walletAddress):function(t,s){return`https://explorer.solana.com/account/${t}?chain=${s}`}(t.walletAddress,t.chainId),target:`_blank`,children:d(t.walletAddress)}),y=s.a`
  &:hover {
    text-decoration: underline;
  }
`;export{l as i,p as n,f as r,v as t};