// The header and footer every Proof Guard page shares.

export function SiteNav() {
  return (
    <header className="pg-nav">
      <a className="pg-mark" href="/">
        <img className="pg-face" src="/bots/proof.png" alt="" />
        Proof Guard
      </a>
      <nav>
        <a href="/#live">Live</a>
        <a href="/#use">Use it</a>
        <a href="/#lock">Vault</a>
        <a href="/autopilot">Atlas</a>
        <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
          GitHub
        </a>
      </nav>
    </header>
  );
}

export function SiteFoot() {
  return (
    <footer className="pg-foot">
      <div className="pg-foot-row">
        <span className="pg-mark small">
          <img className="pg-face" src="/bots/proof.png" alt="" />
          Proof Guard
        </span>
        <nav>
          <a href="/#use">Use it</a>
          <a href="/vault">Vault</a>
          <a href="/proof">Trap test</a>
          <a href="/autopilot">Atlas</a>
          <a href="/connect">Connect</a>
          <a href="https://youtu.be/R2akBzSYKDU" target="_blank" rel="noreferrer">
            Demo video
          </a>
          <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </div>
      <a className="pg-cg" href="https://www.coingecko.com/en/api?utm_source=proof-guard&utm_medium=referral" target="_blank" rel="noreferrer">
        <img src="/brand/coingecko-api-dark.svg" alt="Data powered by CoinGecko API" />
      </a>
      <p className="pg-small">
        Made by the team behind <a href="https://oovi.conuron.com" target="_blank" rel="noreferrer">oovi</a> · Data powered by{" "}
        <a href="https://www.coingecko.com/en/api?utm_source=proof-guard&utm_medium=referral" target="_blank" rel="noreferrer">
          CoinGecko API
        </a>{" "}
        · Not financial advice
      </p>
    </footer>
  );
}
