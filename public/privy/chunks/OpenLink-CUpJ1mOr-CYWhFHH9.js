import{o}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";var i=t(),a=o(n(),1),e=o=>{let[n,t]=a.useState(!1);return i.jsx(r,{color:o.color,href:o.url,target:`_blank`,rel:`noreferrer noopener`,onClick:()=>{t(!0),setTimeout((()=>t(!1)),1500)},justOpened:n,children:o.text})},r=s.a`
  display: flex;
  align-items: center;
  gap: 6px;

  && {
    margin: 8px 2px;
    font-size: 14px;
    color: ${o=>o.justOpened?`var(--privy-color-foreground)`:o.color||`var(--privy-color-foreground-3)`};
    font-weight: ${o=>o.justOpened?500:`normal`};
    transition: color 350ms ease;

    :focus,
    :active {
      background-color: transparent;
      border: none;
      outline: none;
      box-shadow: none;
    }

    :hover {
      color: ${o=>o.justOpened?`var(--privy-color-foreground)`:`var(--privy-color-foreground-2)`};
    }

    :active {
      color: var(--privy-color-foreground);
      font-weight: 500;
    }

    @media (max-width: 440px) {
      margin: 12px 2px;
    }
  }

  svg {
    width: 14px;
    height: 14px;
  }
`;export{e as t};