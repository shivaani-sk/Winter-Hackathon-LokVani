import { useState, type FormEvent } from "react";

export default function Login({ onLogin }: { onLogin: (name: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 6) return setError("Use at least 6 characters for the password.");
    onLogin(email.split("@")[0]); // demo only: nothing is checked or stored
  }

  return (
    <div className="login">
      <div className="hello">
        <h1>LokVani</h1>
        <p>Public services, in your language.</p>
        <p lang="hi">आपकी भाषा में मदद</p>
        <p lang="ta">உங்கள் மொழியில் உதவி</p>
        <p lang="bn">আপনার ভাষায় সাহায্য</p>
      </div>
      <form onSubmit={submit}>
        <h2>Sign in</h2>
        <label>Email
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label>Password
          <input type="password" required value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        <p className="error" role="alert">{error}</p>
        <button>Sign in</button>
        <small>Demo sign-in. Don’t use a real password.</small>
      </form>
    </div>
  );
}
