import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n as t,t as n}from"./jsx-runtime-ClzDbNfR.js";import{t as i}from"./ChevronDownIcon-DcycDcK7.js";import{s as r}from"./Loader-UAZqxsnw-BeODusvQ.js";import{H,O as o,W}from"./esm-33hHX0ax.js";import{c,i as l,l as u,r as d,t as f}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{a,i as m,n as h,r as g,t as _}from"./Value-D-JAYuj8-DJIDFlfP.js";import{t as v}from"./ErrorMessage-D8VaAP5m-C5zEpltU.js";import{t as y}from"./LabelXs-oqZNqbm_-hpHYcYnL.js";import{t as ee}from"./Subtitle-CV-2yKE4-BgDiB5xU.js";import{t as te}from"./Title-BnzYV3Is-B0QdYA6c.js";import{t as b}from"./Address-TaaqlHC--B64oJUNK.js";import{t as x}from"./WalletInfoCard-CniT8lDU-5Q7q8ThY.js";import{A,m as ne}from"./user-D5xiIl3N-Te27Fszk.js";import{t as re}from"./useActiveWallet-UafisdPg-Bzb14FPe.js";import{n as C}from"./LoadingSkeleton-BMsgO5PV-DEEeeFSz.js";import{On as w}from"./call-B_RcJSJA.js";import{t as T}from"./shared-FM0rljBt-BBRdwAD-.js";import{n as E,t as D}from"./Checkbox-D1EDeo41-A3jNno5q.js";import{t as O}from"./ErrorBanner-BcpGRt0h-C8jU8IYj.js";import{t as k}from"./WarningBanner-ZZqCEtZK-DOx1gvcA.js";import{t as S}from"./index.browser-B-2oPASW.js";import{n as j}from"./JsonTree-BHzNC-ic-CQHxl4Mt.js";import{t as M}from"./ExclamationCircleIcon-D4amhTlw.js";var N=e(t()),P=e(t(),1),ie=N.forwardRef(function({title:e,titleId:t,...n},r){return N.createElement(`svg`,Object.assign({xmlns:`http://www.w3.org/2000/svg`,fill:`none`,viewBox:`0 0 24 24`,strokeWidth:1.5,stroke:`currentColor`,"aria-hidden":`true`,"data-slot":`icon`,ref:r,"aria-labelledby":t},n),e?N.createElement(`title`,{id:t},e):null,N.createElement(`path`,{strokeLinecap:`round`,strokeLinejoin:`round`,d:`M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3`}))}),ae=N.forwardRef(function({title:e,titleId:t,...n},r){return N.createElement(`svg`,Object.assign({xmlns:`http://www.w3.org/2000/svg`,fill:`none`,viewBox:`0 0 24 24`,strokeWidth:1.5,stroke:`currentColor`,"aria-hidden":`true`,"data-slot":`icon`,ref:r,"aria-labelledby":t},n),e?N.createElement(`title`,{id:t},e):null,N.createElement(`path`,{strokeLinecap:`round`,strokeLinejoin:`round`,d:`m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z`}))}),F=n(),I=N.forwardRef(function({title:e,titleId:t,...n},r){return N.createElement(`svg`,Object.assign({xmlns:`http://www.w3.org/2000/svg`,fill:`none`,viewBox:`0 0 24 24`,strokeWidth:1.5,stroke:`currentColor`,"aria-hidden":`true`,"data-slot":`icon`,ref:r,"aria-labelledby":t},n),e?N.createElement(`title`,{id:t},e):null,N.createElement(`path`,{strokeLinecap:`round`,strokeLinejoin:`round`,d:`M8.25 7.5V6.108c0-1.135.845-2.098 1.976-2.192.373-.03.748-.057 1.123-.08M15.75 18H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08M15.75 18.75v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5A3.375 3.375 0 0 0 6.375 7.5H5.25m11.9-3.664A2.251 2.251 0 0 0 15 2.25h-1.5a2.251 2.251 0 0 0-2.15 1.586m5.8 0c.065.21.1.433.1.664v.75h-6V4.5c0-.231.035-.454.1-.664M6.75 7.5H4.875c-.621 0-1.125.504-1.125 1.125v12c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V16.5a9 9 0 0 0-9-9Z`}))}),L=r(_)`
  cursor: pointer;
  display: inline-flex;
  gap: 8px;
  align-items: center;
  color: var(--privy-color-accent);
  svg {
    fill: var(--privy-color-accent);
  }
`,R=({iconUrl:e,value:t,symbol:n,usdValue:r,nftName:i,nftCount:H,decimals:o,$isLoading:W})=>{if(W)return F.jsx(z,{$isLoading:W});let c=t&&r&&o?function(e,t,n){let r=parseFloat(e),i=parseFloat(n);if(r===0||i===0||Number.isNaN(r)||Number.isNaN(i))return e;let H=Math.ceil(-Math.log10(.01/(i/r))),o=10**(H=Math.max(H=Math.min(H,t),1)),W=+(Math.floor(r*o)/o).toFixed(H).replace(/\.?0+$/,``);return Intl.NumberFormat(void 0,{maximumFractionDigits:t}).format(W)}(t,o,r):t;return F.jsxs(`div`,{children:[F.jsxs(z,{$isLoading:W,children:[e&&F.jsx(V,{src:e,alt:`Token icon`}),H&&H>1?H+`x`:void 0,` `,i,c,` `,n]}),r&&F.jsxs(B,{$isLoading:W,children:[`$`,r]})]})},z=r.span`
  color: var(--privy-color-foreground);
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.375rem;
  word-break: break-all;
  text-align: right;
  display: flex;
  justify-content: flex-end;

  /**
   * @NOTE This is a code smell anti-pattern for styling components.
   * We are mixing JSX definitions with styled-components CSS definitions.
   * This is not ideal and should be refactored in the future to separate concerns.
   * This is also hard to read, as it makes it difficult to understand the structure
   * of the component and its styles by viewing the JSX.
   */

  ${C}
`,B=r.span`
  color: var(--privy-color-foreground-2);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  word-break: break-all;
  text-align: right;
  display: flex;
  justify-content: flex-end;

  ${C}
`,V=r.img`
  height: 14px;
  width: 14px;
  margin-right: 4px;
  object-fit: contain;
`,oe=e=>{let{chain:t,transactionDetails:n,isTokenContractInfoLoading:r,symbol:i}=e,{action:H,functionName:o}=n;return F.jsx(T,{children:F.jsxs(a,{children:[H!==`transaction`&&F.jsxs(m,{children:[F.jsx(_,{children:`Action`}),F.jsx(h,{children:o})]}),o===`mint`&&`args`in n&&n.args.filter((e=>e)).map(((e,n)=>F.jsxs(m,{children:[F.jsx(_,{children:`Param ${n}`}),F.jsx(h,{children:typeof e==`string`&&w(e)?F.jsx(b,{address:e,url:t?.blockExplorers?.default?.url,showCopyIcon:!1}):e?.toString()})]},n))),o===`setApprovalForAll`&&n.operator&&F.jsxs(m,{children:[F.jsx(_,{children:`Operator`}),F.jsx(h,{children:F.jsx(b,{address:n.operator,url:t?.blockExplorers?.default?.url,showCopyIcon:!1})})]}),o===`setApprovalForAll`&&n.approved!==void 0&&F.jsxs(m,{children:[F.jsx(_,{children:`Set approval to`}),F.jsx(h,{children:n.approved?`true`:`false`})]}),o===`transfer`||o===`transferWithMemo`||o===`transferFrom`||o===`safeTransferFrom`||o===`approve`?F.jsxs(F.Fragment,{children:[`formattedAmount`in n&&n.formattedAmount&&F.jsxs(m,{children:[F.jsx(_,{children:`Amount`}),F.jsxs(h,{$isLoading:r,children:[n.formattedAmount,` `,i]})]}),`tokenId`in n&&n.tokenId&&F.jsxs(m,{children:[F.jsx(_,{children:`Token ID`}),F.jsx(h,{children:n.tokenId.toString()})]})]}):null,o===`safeBatchTransferFrom`&&F.jsxs(F.Fragment,{children:[`amounts`in n&&n.amounts&&F.jsxs(m,{children:[F.jsx(_,{children:`Amounts`}),F.jsx(h,{children:n.amounts.join(`, `)})]}),`tokenIds`in n&&n.tokenIds&&F.jsxs(m,{children:[F.jsx(_,{children:`Token IDs`}),F.jsx(h,{children:n.tokenIds.join(`, `)})]})]}),o===`approve`&&n.spender&&F.jsxs(m,{children:[F.jsx(_,{children:`Spender`}),F.jsx(h,{children:F.jsx(b,{address:n.spender,url:t?.blockExplorers?.default?.url,showCopyIcon:!1})})]}),(o===`transferFrom`||o===`safeTransferFrom`||o===`safeBatchTransferFrom`)&&n.transferFrom&&F.jsxs(m,{children:[F.jsx(_,{children:`Transferring from`}),F.jsx(h,{children:F.jsx(b,{address:n.transferFrom,url:t?.blockExplorers?.default?.url,showCopyIcon:!1})})]}),(o===`transferFrom`||o===`safeTransferFrom`||o===`safeBatchTransferFrom`)&&n.transferTo&&F.jsxs(m,{children:[F.jsx(_,{children:`Transferring to`}),F.jsx(h,{children:F.jsx(b,{address:n.transferTo,url:t?.blockExplorers?.default?.url,showCopyIcon:!1})})]})]})})},se=({variant:e,setPreventMaliciousTransaction:t,colorScheme:n=`light`,preventMaliciousTransaction:r})=>e===`warn`?F.jsx(p,{children:F.jsxs(k,{theme:n,children:[F.jsx(`span`,{style:{fontWeight:`500`},children:`Warning: Suspicious transaction`}),F.jsx(`br`,{}),`This has been flagged as a potentially deceptive request. Approving could put your assets or funds at risk.`]})}):e===`error`?F.jsx(F.Fragment,{children:F.jsxs(p,{children:[F.jsx(O,{theme:n,children:F.jsxs(`div`,{children:[F.jsx(`strong`,{children:`This is a malicious transaction`}),F.jsx(`br`,{}),`This transaction transfers tokens to a known malicious address. Proceeding may result in the loss of valuable assets.`]})}),F.jsxs(U,{children:[F.jsx(D,{color:`var(--privy-color-error)`,checked:!r,readOnly:!0,onClick:()=>t(!r)}),F.jsx(`span`,{children:`I understand and want to proceed anyways.`})]})]})}):e===`unavailable`?F.jsx(p,{children:F.jsxs(k,{theme:n,children:[F.jsx(`span`,{style:{fontWeight:`500`},children:`Transaction could not be verified`}),F.jsx(`br`,{}),`Security scanning is unavailable for this transaction. Review the details carefully before approving.`]})}):null,p=r.div`
  margin-top: 1.5rem;
`,U=r.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.75rem;
`,s=({transaction:e})=>F.jsx(ce,{as:`pre`,"aria-label":`Raw transaction data`,tabIndex:0,children:S().decode(e)}),ce=r(j)`
  && {
    margin-top: 1rem;
  }

  min-width: 0;
  max-width: 100%;
  overflow: auto;
  overflow-wrap: anywhere;
`,le=({transactionRequest:e})=>F.jsx(ue,{as:`pre`,"aria-label":`Raw transaction data`,tabIndex:0,children:JSON.stringify(e,((e,t)=>typeof t==`bigint`?t.toString():t),2)}),ue=r(j)`
  && {
    margin-top: 1rem;
  }

  min-width: 0;
  max-width: 100%;
  overflow: auto;
  overflow-wrap: anywhere;
`,de=({transactionIndex:e,maxIndex:t})=>typeof e!=`number`||t===0?``:` (${e+1} / ${t+1})`,et=({img:e,submitError:t,prepareError:n,onClose:r,action:H,title:W,subtitle:l,txValue:y,rawTransaction:x,to:A,tokenAddress:C,network:w,missingFunds:T,fee:E,from:D,cta:O,disabled:k,chain:S,isSubmitting:j,isPreparing:M,isTokenPriceLoading:N,isTokenContractInfoLoading:I,isSponsored:z,symbol:B,balance:V,onClick:p,transactionDetails:U,transactionIndex:s,maxIndex:ce,onBack:ue,chainName:et,validation:G,hasScanDetails:K,setIsScanDetailsOpen:q,preventMaliciousTransaction:ot,setPreventMaliciousTransaction:st,tokensSent:J,tokensReceived:Y,isScanning:ct,isCancellable:lt,functionName:ut})=>{let[X,dt]=P.useState(!1),{showTransactionDetails:Z,setShowTransactionDetails:Q,hasMoreDetails:en,isErc20Ish:$}=(e=>{let[t,n]=P.useState(!1),r=!0,i=!1;return(!e||e.isErc20Ish||e.action===`transaction`)&&(r=!1),r&&(i=Object.entries(e||{}).some((([e,t])=>t&&![`action`,`isErc20Ish`,`isNFTIsh`].includes(e)))),{showTransactionDetails:t,setShowTransactionDetails:n,hasMoreDetails:r&&i,isErc20Ish:e?.isErc20Ish}})(U),tn=ne(),nn=$&&I||M||N||ct;return F.jsxs(F.Fragment,{children:[F.jsx(f,{onClose:r,backFn:ue}),e&&F.jsx(rt,{children:e}),F.jsxs(te,{style:{marginTop:e?`1.5rem`:0},children:[W,F.jsx(de,{maxIndex:ce,transactionIndex:s})]}),F.jsx(ee,{children:l}),X&&x&&F.jsx(le,{transactionRequest:x}),F.jsxs(a,{style:{marginTop:`1rem`,display:X?`none`:void 0},children:[y!==void 0&&BigInt(y)!==0n&&F.jsxs(m,{children:[F.jsx(_,{children:`Value`}),F.jsxs(h,{children:[o({amount:BigInt(y),decimals:S?.nativeCurrency.decimals??18}),` `,S?.nativeCurrency.symbol??`ETH`]})]}),(!!J[0]||nn)&&F.jsxs(m,{children:[Y.length>0?F.jsx(_,{children:`Send`}):F.jsx(_,{children:H===`approve`?`Approval amount`:`Amount`}),F.jsxs(`div`,{className:`flex flex-col`,children:[J.length===0&&F.jsx(h,{children:`--`}),J.map(((e,t)=>F.jsx(R,{iconUrl:e.iconUrl,value:ut===`setApprovalForAll`?`All`:e.value,usdValue:e.usdValue,symbol:e.symbol,nftName:e.nftName,nftCount:e.nftCount,decimals:e.decimals},t)))]})]}),Y.length>0&&F.jsxs(m,{children:[F.jsx(_,{children:`Receive`}),F.jsx(`div`,{className:`flex flex-col`,children:Y.map(((e,t)=>F.jsx(R,{iconUrl:e.iconUrl,value:e.value,usdValue:e.usdValue,symbol:e.symbol,nftName:e.nftName,nftCount:e.nftCount,decimals:e.decimals},t)))})]}),U&&`spender`in U&&U?.spender?F.jsxs(m,{children:[F.jsx(_,{children:`Spender`}),F.jsx(h,{children:F.jsx(b,{address:U.spender,url:S?.blockExplorers?.default?.url})})]}):null,A&&F.jsxs(m,{children:[F.jsx(_,{children:`To`}),F.jsx(h,{children:F.jsx(b,{address:A,url:S?.blockExplorers?.default?.url,showCopyIcon:!0})})]}),C&&F.jsxs(m,{children:[F.jsx(_,{children:`Token address`}),F.jsx(h,{children:F.jsx(b,{address:C,url:S?.blockExplorers?.default?.url})})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Network`}),F.jsx(h,{children:w})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Estimated fee`}),F.jsx(h,{$isLoading:M||N||z===void 0,children:z?F.jsxs(it,{children:[F.jsxs(at,{children:[`Sponsored by `,tn.name]}),F.jsx(ae,{height:16,width:16})]}):E})]}),en&&!K&&F.jsxs(F.Fragment,{children:[F.jsx(m,{className:`cursor-pointer`,onClick:()=>Q(!Z),children:F.jsxs(g,{className:`flex items-center gap-x-1`,children:[`Details`,` `,F.jsx(i,{style:{width:`0.75rem`,marginLeft:`0.25rem`,transform:Z?`rotate(180deg)`:void 0}})]})}),Z&&U&&F.jsx(oe,{action:H,chain:S,transactionDetails:U,isTokenContractInfoLoading:I,symbol:B})]}),K&&F.jsx(m,{children:F.jsxs(L,{onClick:()=>q(!0),children:[F.jsx(`span`,{className:`text-color-primary`,children:`Details`}),F.jsx(ie,{height:`14px`,width:`14px`,strokeWidth:`2`})]})})]}),x&&F.jsx(m,{style:{marginTop:`0.5rem`},children:F.jsx(L,{as:`button`,type:`button`,onClick:()=>dt((e=>!e)),children:X?`View formatted`:`View raw`})}),F.jsx(re,{}),t?F.jsx(v,{style:{marginTop:`2rem`},children:t.message}):n&&s===0?F.jsx(v,{style:{marginTop:`2rem`},children:n.shortMessage??nt}):null,F.jsx(se,{variant:G,preventMaliciousTransaction:ot,setPreventMaliciousTransaction:st}),F.jsx(tt,{$useSmallMargins:!(!n&&!t&&G!==`warn`&&G!==`error`&&G!==`unavailable`),address:D,balance:V,errMsg:M||n||t||!T?void 0:`Add funds on ${S?.name??et} to complete transaction.`}),F.jsx(u,{style:{marginTop:`1rem`},loading:j,disabled:k||M,onClick:p,children:O}),lt&&F.jsx(c,{style:{marginTop:`1rem`},onClick:r,isSubmitting:!1,children:`Not now`}),F.jsx(d,{})]})},G=({rawTransaction:e,img:t,title:n,subtitle:r,cta:H,instructions:W,network:c,blockExplorerUrl:l,isMissingFunds:g,submitError:x,parseError:A,total:C,swap:w,transactingWalletAddress:T,fee:E,balance:D,disabled:O,isSubmitting:k,isPreparing:S,isTokenPriceLoading:j,onClick:M,onClose:N,onBack:ie,isSponsored:I})=>{let R=S||j,[z,B]=P.useState(!1),[V,oe]=P.useState(!1),se=ne();return F.jsxs(F.Fragment,{children:[F.jsx(f,{onClose:N,backFn:ie}),t&&F.jsx(rt,{children:t}),F.jsx(te,{style:{marginTop:t?`1.5rem`:0},children:n}),F.jsx(ee,{children:r}),V&&F.jsx(s,{transaction:e}),F.jsxs(a,{style:{marginTop:`1rem`,marginBottom:`.5rem`,display:V?`none`:void 0},children:[(C||R)&&F.jsxs(m,{children:[F.jsx(_,{children:`Amount`}),F.jsx(h,{$isLoading:R,children:C})]}),w&&F.jsxs(m,{children:[F.jsx(_,{children:`Swap`}),F.jsx(h,{children:w})]}),c&&F.jsxs(m,{children:[F.jsx(_,{children:`Network`}),F.jsx(h,{children:c})]}),(E||R||I!==void 0)&&F.jsxs(m,{children:[F.jsx(_,{children:`Estimated fee`}),F.jsx(h,{$isLoading:R,children:I&&!R?F.jsxs(it,{children:[F.jsxs(at,{children:[`Sponsored by `,se.name]}),F.jsx(ae,{height:16,width:16})]}):E})]})]}),F.jsx(m,{style:{display:V?`none`:void 0},children:F.jsxs(L,{onClick:()=>B((e=>!e)),children:[F.jsx(`span`,{children:`Advanced`}),F.jsx(i,{height:`16px`,width:`16px`,strokeWidth:`2`,style:{transition:`all 300ms`,transform:z?`rotate(180deg)`:void 0}})]})}),!V&&z&&F.jsx(F.Fragment,{children:W.map(((e,t)=>e.type===`sol-transfer`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsxs(y,{children:[`Transfer `,e.withSeed?`with seed`:``]})}),F.jsxs(m,{children:[F.jsx(_,{children:`Amount`}),F.jsxs(h,{children:[o({amount:e.value,decimals:e.token.decimals}),` `,e.token.symbol]})]}),!!e.toAccount&&F.jsxs(m,{children:[F.jsx(_,{children:`Destination`}),F.jsx(h,{children:F.jsx(b,{address:e.toAccount,url:l})})]})]},t):e.type===`spl-transfer`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsxs(y,{children:[`Transfer `,e.token.symbol]})}),F.jsxs(m,{children:[F.jsx(_,{children:`Amount`}),F.jsx(h,{children:e.value.toString()})]}),!!e.fromAta&&F.jsxs(m,{children:[F.jsx(_,{children:`Source`}),F.jsx(h,{children:F.jsx(b,{address:e.fromAta,url:l})})]}),!!e.toAta&&F.jsxs(m,{children:[F.jsx(_,{children:`Destination`}),F.jsx(h,{children:F.jsx(b,{address:e.toAta,url:l})})]}),!!e.token.address&&F.jsxs(m,{children:[F.jsx(_,{children:`Token`}),F.jsx(h,{children:F.jsx(b,{address:e.token.address,url:l})})]})]},t):e.type===`ata-creation`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsx(y,{children:`Create token account`})}),F.jsxs(m,{children:[F.jsx(_,{children:`Program ID`}),F.jsx(h,{children:F.jsx(b,{address:e.program,url:l})})]}),!!e.owner&&F.jsxs(m,{children:[F.jsx(_,{children:`Owner`}),F.jsx(h,{children:F.jsx(b,{address:e.owner,url:l})})]})]},t):e.type===`create-account`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsxs(y,{children:[`Create account `,e.withSeed?`with seed`:``]})}),!!e.account&&F.jsxs(m,{children:[F.jsx(_,{children:`Account`}),F.jsx(h,{children:F.jsx(b,{address:e.account,url:l})})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Amount`}),F.jsxs(h,{children:[o({amount:e.value,decimals:9}),` SOL`]})]})]},t):e.type===`spl-init-account`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsx(y,{children:`Initialize token account`})}),!!e.account&&F.jsxs(m,{children:[F.jsx(_,{children:`Account`}),F.jsx(h,{children:F.jsx(b,{address:e.account,url:l})})]}),!!e.mint&&F.jsxs(m,{children:[F.jsx(_,{children:`Mint`}),F.jsx(h,{children:F.jsx(b,{address:e.mint,url:l})})]}),!!e.owner&&F.jsxs(m,{children:[F.jsx(_,{children:`Owner`}),F.jsx(h,{children:F.jsx(b,{address:e.owner,url:l})})]})]},t):e.type===`spl-close-account`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsx(y,{children:`Close token account`})}),!!e.source&&F.jsxs(m,{children:[F.jsx(_,{children:`Source`}),F.jsx(h,{children:F.jsx(b,{address:e.source,url:l})})]}),!!e.destination&&F.jsxs(m,{children:[F.jsx(_,{children:`Destination`}),F.jsx(h,{children:F.jsx(b,{address:e.destination,url:l})})]}),!!e.owner&&F.jsxs(m,{children:[F.jsx(_,{children:`Owner`}),F.jsx(h,{children:F.jsx(b,{address:e.owner,url:l})})]})]},t):e.type===`spl-sync-native`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsx(y,{children:`Sync native`})}),F.jsxs(m,{children:[F.jsx(_,{children:`Program ID`}),F.jsx(h,{children:F.jsx(b,{address:e.program,url:l})})]})]},t):e.type===`raydium-swap-base-input`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsxs(y,{children:[`Raydium swap`,` `,e.tokenIn&&e.tokenOut?`${e.tokenIn.symbol} → ${e.tokenOut.symbol}`:``]})}),F.jsxs(m,{children:[F.jsx(_,{children:`Amount in`}),F.jsx(h,{children:e.amountIn.toString()})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Minimum amount out`}),F.jsx(h,{children:e.minimumAmountOut.toString()})]}),e.mintIn&&F.jsxs(m,{children:[F.jsx(_,{children:`Token in`}),F.jsx(h,{children:F.jsx(b,{address:e.mintIn,url:l})})]}),e.mintOut&&F.jsxs(m,{children:[F.jsx(_,{children:`Token out`}),F.jsx(h,{children:F.jsx(b,{address:e.mintOut,url:l})})]})]},t):e.type===`raydium-swap-base-output`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsxs(y,{children:[`Raydium swap`,` `,e.tokenIn&&e.tokenOut?`${e.tokenIn.symbol} → ${e.tokenOut.symbol}`:``]})}),F.jsxs(m,{children:[F.jsx(_,{children:`Max amount in`}),F.jsx(h,{children:e.maxAmountIn.toString()})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Amount out`}),F.jsx(h,{children:e.amountOut.toString()})]}),e.mintIn&&F.jsxs(m,{children:[F.jsx(_,{children:`Token in`}),F.jsx(h,{children:F.jsx(b,{address:e.mintIn,url:l})})]}),e.mintOut&&F.jsxs(m,{children:[F.jsx(_,{children:`Token out`}),F.jsx(h,{children:F.jsx(b,{address:e.mintOut,url:l})})]})]},t):e.type===`jupiter-swap-shared-accounts-route`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsxs(y,{children:[`Jupiter swap`,` `,e.tokenIn&&e.tokenOut?`${e.tokenIn.symbol} → ${e.tokenOut.symbol}`:``]})}),F.jsxs(m,{children:[F.jsx(_,{children:`In amount`}),F.jsx(h,{children:e.inAmount.toString()})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Quoted out amount`}),F.jsx(h,{children:e.quotedOutAmount.toString()})]}),e.mintIn&&F.jsxs(m,{children:[F.jsx(_,{children:`Token in`}),F.jsx(h,{children:F.jsx(b,{address:e.mintIn,url:l})})]}),e.mintOut&&F.jsxs(m,{children:[F.jsx(_,{children:`Token out`}),F.jsx(h,{children:F.jsx(b,{address:e.mintOut,url:l})})]})]},t):e.type===`jupiter-swap-exact-out-route`?F.jsxs(K,{children:[F.jsx(m,{children:F.jsxs(y,{children:[`Jupiter swap`,` `,e.tokenIn&&e.tokenOut?`${e.tokenIn.symbol} → ${e.tokenOut.symbol}`:``]})}),F.jsxs(m,{children:[F.jsx(_,{children:`Quoted in amount`}),F.jsx(h,{children:e.quotedInAmount.toString()})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Amount out`}),F.jsx(h,{children:e.outAmount.toString()})]}),e.mintIn&&F.jsxs(m,{children:[F.jsx(_,{children:`Token in`}),F.jsx(h,{children:F.jsx(b,{address:e.mintIn,url:l})})]}),e.mintOut&&F.jsxs(m,{children:[F.jsx(_,{children:`Token out`}),F.jsx(h,{children:F.jsx(b,{address:e.mintOut,url:l})})]})]},t):F.jsxs(K,{children:[F.jsxs(m,{children:[F.jsx(_,{children:`Program ID`}),F.jsx(h,{children:F.jsx(b,{address:e.program,url:l})})]}),F.jsxs(m,{children:[F.jsx(_,{children:`Data`}),F.jsx(h,{children:e.discriminator})]})]},t)))}),F.jsx(m,{style:{marginTop:`0.5rem`},children:F.jsx(L,{as:`button`,type:`button`,onClick:()=>oe((e=>!e)),children:V?`View formatted`:`View raw`})}),F.jsx(re,{}),x?F.jsx(v,{style:{marginTop:`2rem`},children:x.message}):A?F.jsx(v,{style:{marginTop:`2rem`},children:nt}):null,F.jsx(tt,{$useSmallMargins:!(!A&&!x),title:``,address:T,balance:D,errMsg:S||A||x||!g?void 0:`Add funds on Solana to complete transaction.`}),F.jsx(u,{style:{marginTop:`1rem`},loading:k,disabled:O||S,onClick:M,children:H}),F.jsx(d,{})]})},tt=r(x)`
  ${e=>e.$useSmallMargins?`margin-top: 0.5rem;`:`margin-top: 2rem;`}
`,K=r(a)`
  margin-top: 0.5rem;
  border: 1px solid var(--privy-color-foreground-4);
  border-radius: var(--privy-border-radius-sm);
  padding: 0.5rem;
`,nt=`There was an error preparing your transaction. Your transaction request will likely fail.`,rt=r.div`
  display: flex;
  width: 100%;
  justify-content: center;
  max-height: 40px;

  > img {
    object-fit: contain;
    border-radius: var(--privy-border-radius-sm);
  }
`,it=r.span`
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
`,at=r.span`
  font-size: 14px;
  font-weight: 500;
  color: var(--privy-color-foreground);
`,q=e=>e?.code===W.COMPLIANCE_BLOCKED,ot=()=>F.jsxs(lt,{children:[F.jsx(X,{}),F.jsx(ut,{})]}),st=({transactionError:e,chainId:t,onClose:n,onRetry:r,chainType:i,transactionHash:o})=>{let{chains:c}=A(),[u,d]=P.useState(!1),{errorCode:a,errorMessage:m}=((e,t)=>{if(e instanceof H&&e.code===W.MISSING_MFA_ENROLLMENT)return{errorCode:`MFA enrollment required`,errorMessage:e.message};if(t===`ethereum`)return q(e)?{errorCode:`Transaction blocked`,errorMessage:e.message}:{errorCode:e.details??e.message,errorMessage:e.shortMessage};let n=e.txSignature,r=e?.transactionMessage||`Something went wrong.`;if(Array.isArray(e.logs)){let t=e.logs.find((e=>/insufficient (lamports|funds)/gi.test(e)));t&&(r=t)}return{transactionHash:n,errorMessage:r}})(e,i),h=q(e),g=(({chains:e,chainId:t,chainType:n,transactionHash:r})=>n===`ethereum`?e.find((e=>e.id===t))?.blockExplorers?.default.url??`https://etherscan.io`:function(e,t){return`https://explorer.solana.com/tx/${e}?chain=${t}`}(r||``,t))({chains:c,chainId:t,chainType:i,transactionHash:o});return F.jsxs(F.Fragment,{children:[F.jsx(f,{onClose:n}),F.jsxs(J,{children:[F.jsx(ot,{}),F.jsx(Y,{children:a}),F.jsx(ct,{children:h?`This transaction cannot be completed.`:`Please try again.`}),F.jsxs(Q,{children:[F.jsx(Z,{children:`Error message`}),F.jsx($,{$clickable:!1,children:m})]}),o&&F.jsxs(Q,{children:[F.jsx(Z,{children:`Transaction hash`}),F.jsxs(en,{children:[`Copy this hash to view details about the transaction on a`,` `,F.jsx(`u`,{children:F.jsx(`a`,{href:g,children:`block explorer`})}),`.`]}),F.jsxs($,{$clickable:!0,onClick:async()=>{await navigator.clipboard.writeText(o),d(!0)},children:[o,F.jsx(rn,{clicked:u})]})]}),!h&&F.jsx(dt,{onClick:()=>r({resetNonce:!!o}),children:`Retry transaction`})]}),F.jsx(l,{})]})},J=r.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
`,Y=r.span`
  color: var(--privy-color-foreground);
  font-size: 1.125rem;
  font-weight: 500;
  line-height: 1.25rem; /* 111.111% */
  text-align: center;
  margin: 10px;
`,ct=r.span`
  margin-top: 4px;
  margin-bottom: 10px;
  color: var(--privy-color-foreground-3);
  text-align: center;

  font-size: 0.875rem;
  font-style: normal;
  font-weight: 400;
  line-height: 20px; /* 142.857% */
  letter-spacing: -0.008px;
`,lt=r.div`
  position: relative;
  width: 60px;
  height: 60px;
  margin: 10px;
  display: flex;
  justify-content: center;
  align-items: center;
`,ut=r(M)`
  position: absolute;
  width: 35px;
  height: 35px;
  color: var(--privy-color-error);
`,X=r.div`
  position: absolute;
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background-color: var(--privy-color-error);
  opacity: 0.1;
`,dt=r(u)`
  && {
    margin-top: 24px;
  }
  transition:
    color 350ms ease,
    background-color 350ms ease;
`,Z=r.span`
  width: 100%;
  text-align: left;
  font-size: 0.825rem;
  color: var(--privy-color-foreground);
  padding: 4px;
`,Q=r.div`
  width: 100%;
  margin: 5px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
`,en=r.text`
  position: relative;
  width: 100%;
  padding: 5px;
  font-size: 0.8rem;
  color: var(--privy-color-foreground-3);
  text-align: left;
  overflow-wrap: break-word;
`,$=r.span`
  position: relative;
  width: 100%;
  background-color: var(--privy-color-background-2);
  padding: 8px 12px;
  border-radius: 10px;
  margin-top: 5px;
  font-size: 14px;
  color: var(--privy-color-foreground-3);
  text-align: left;
  overflow-wrap: break-word;
  ${e=>e.$clickable&&`cursor: pointer;
  transition: background-color 0.3s;
  padding-right: 45px;

  &:hover {
    background-color: var(--privy-color-foreground-4);
  }`}
`,tn=r(I)`
  position: absolute;
  top: 13px;
  right: 13px;
  width: 24px;
  height: 24px;
`,nn=r(E)`
  position: absolute;
  top: 13px;
  right: 13px;
  width: 24px;
  height: 24px;
`,rn=({clicked:e})=>F.jsx(e?nn:tn,{});export{G as n,et as r,st as t};