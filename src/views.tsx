import type { Child } from "hono/jsx";

const STYLE = `
:root{color-scheme:light dark;--bg:light-dark(#f1dfbb,#1a0f08);--ink:light-dark(#2a170a,#f1dfbb);--soft:light-dark(#6b4c30,#b99b77);--line:light-dark(#d4b98b,#3e2817);--card:light-dark(#f8ecd4,#24160c);--red:light-dark(#b8361a,#ff7a4d)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif;min-height:100svh;display:grid;place-items:center;padding:24px 16px}
main{width:100%;max-width:380px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:28px 24px;text-align:center}
h1{font:800 40px/1 "Big Shoulders Stencil Display",Impact,sans-serif;margin:0 0 8px}
p{margin:0 0 20px;color:var(--soft)}
.error{color:var(--red);font-weight:600}
.button,button{display:inline-block;font:600 16px Inter,sans-serif;padding:12px 20px;min-height:44px;border-radius:999px;border:0;background:var(--ink);color:var(--bg);text-decoration:none;cursor:pointer}
.dev{margin-top:20px;display:grid;gap:8px}
.dev input{font:16px Inter,sans-serif;padding:10px 12px;border-radius:10px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink)}
a.back{display:inline-block;margin-top:18px;color:var(--soft);font-size:14px}
`;

function Layout(props: { title: string; children: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Stencil+Display:wght@800&family=Inter:wght@400;600&display=swap"
          rel="stylesheet"
        />
        <style>{STYLE}</style>
      </head>
      <body>{props.children}</body>
    </html>
  );
}

export function LoginPage(props: { next: string; error?: string; devLogin: boolean }) {
  const q = `?next=${encodeURIComponent(props.next)}`;
  return (
    <Layout title="Sign in · Cajon Grooves">
      <main>
        <h1>Cajon Grooves</h1>
        <p>Sign in to save your grooves and open them on any device.</p>
        {props.error && <p class="error">{props.error}</p>}
        <a class="button" href={`/auth/google${q}`}>Sign in with Google</a>
        {props.devLogin && (
          <form method="get" action="/auth/dev" class="dev">
            <input type="hidden" name="next" value={props.next} />
            <input name="email" type="email" placeholder="dev@example.com" required />
            <button type="submit">Dev sign-in</button>
          </form>
        )}
        <div>
          <a class="back" href="/">Back to the grid</a>
        </div>
      </main>
    </Layout>
  );
}
