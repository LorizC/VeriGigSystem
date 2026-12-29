import{o as e}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{M,U as a,g,t as r,v,z as d}from"./esm-33hHX0ax.js";import{m}from"./user-D5xiIl3N-Te27Fszk.js";import{l}from"./useActiveWallet-UafisdPg-Bzb14FPe.js";import{c,l as p}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{t as u}from"./PhoneCountryDropdown-ByTf_otu-C713_i_s.js";import{t as h}from"./Chip-CZKIKt9K-D9LeMuvN.js";var o=t(),_=e(n(),1),f=_.forwardRef(((e,n)=>{let t=m(),[s,f]=_.useState(!1),{accountType:x}=l(),[S,C]=_.useState(``),[w,T]=_.useState(e.defaultCountry??t?.intl.defaultCountry??`US`),E=g(S,w),D=r(w),O=d(w),k=a(w),A=!E,[j,i]=_.useState(!1),N=k.length,P=n=>{let t=n.target.value;T(t),C(``),e.onChange&&e.onChange({rawPhoneNumber:S,qualifiedPhoneNumber:v(S,t),countryCode:t,isValid:g(S,w)})},F=(n,t)=>{try{let s=n.replace(/\D/g,``)===S.replace(/\D/g,``)?n:D.input(n);C(s),e.onChange&&e.onChange({rawPhoneNumber:s,qualifiedPhoneNumber:v(n,t),countryCode:t,isValid:g(n,t)})}catch(e){console.error(`Error processing phone number:`,e)}},I=()=>{i(!0);let n=v(S,w);e.onSubmit({rawPhoneNumber:S,qualifiedPhoneNumber:n,countryCode:w,isValid:g(S,w)}).finally((()=>i(!1)))};return _.useEffect((()=>{if(e.defaultValue){let n=M(e.defaultValue);D.reset(),P({target:{value:n.countryCode}}),F(n.phone,n.countryCode)}}),[e.defaultValue]),o.jsxs(o.Fragment,{children:[o.jsx(y,{children:o.jsxs(b,{$callingCodeLength:N,$stacked:e.stacked,children:[o.jsx(u,{value:w,onChange:P}),o.jsx(`input`,{ref:n,id:`phone-number-input`,className:`login-method-button`,type:`tel`,placeholder:O,onFocus:()=>f(!0),onChange:e=>{F(e.target.value,w)},onKeyUp:e=>{e.key===`Enter`&&I()},value:S,autoComplete:`tel`}),x!==`phone`||s||e.hideRecent?e.stacked||e.noIncludeSubmitButton?o.jsx(`span`,{}):o.jsx(c,{isSubmitting:j,onClick:I,disabled:A,children:`Submit`}):o.jsx(h,{color:`gray`,children:`Recent`})]})}),e.stacked&&!e.noIncludeSubmitButton?o.jsx(p,{loading:j,loadingText:null,onClick:I,disabled:A,children:`Submit`}):null]})})),y=s.div`
  width: 100%;
`,b=s.label`
  --country-code-dropdown-width: calc(54px + calc(12 * ${e=>e.$callingCodeLength}px));
  --phone-input-extra-padding-left: calc(12px + calc(3 * ${e=>e.$callingCodeLength}px));
  display: block;
  position: relative;
  width: 100%;

  /* Tablet and Up */
  @media (min-width: 441px) {
    --country-code-dropdown-width: calc(52px + calc(10 * ${e=>e.$callingCodeLength}px));
  }

  && > select {
    font-size: 16px;
    height: 24px;
    position: absolute;
    margin: 13px calc(var(--country-code-dropdown-width) / 4);
    line-height: 24px;
    width: var(--country-code-dropdown-width);
    background-color: var(--privy-color-background);
    background-size: auto;
    background-position-x: right;
    cursor: pointer;

    /* Tablet and Up */
    @media (min-width: 441px) {
      font-size: 14px;
      width: var(--country-code-dropdown-width);
    }

    :focus {
      outline: none;
      box-shadow: none;
    }
  }

  && > input {
    font-size: 16px;
    line-height: 24px;
    color: var(--privy-color-foreground);

    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    padding: 12px 88px 12px
      calc(var(--country-code-dropdown-width) + var(--phone-input-extra-padding-left));
    padding-right: ${e=>e.$stacked?`16px`:`88px`};
    flex-grow: 1;
    background: var(--privy-color-background);
    border: 1px solid var(--privy-color-foreground-4);
    border-radius: var(--privy-border-radius-md);
    width: 100%;

    :focus {
      outline: none;
      border-color: var(--privy-color-accent);
    }

    :autofill,
    :-webkit-autofill {
      background: var(--privy-color-background);
    }

    /* Tablet and Up */
    @media (min-width: 441px) {
      font-size: 14px;
      padding-right: 78px;
    }
  }

  && > :last-child {
    right: 16px;
    position: absolute;
    top: 50%;
    transform: translate(0, -50%);
  }

  && > button:last-child {
    right: 0;
    line-height: 24px;
    padding: 13px 17px;

    :focus {
      outline: none;
      border-color: var(--privy-color-accent);
    }
  }

  && > input::placeholder {
    color: var(--privy-color-foreground-3);
  }
`;export{f as t};