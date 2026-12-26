import { useState } from "react";
import Login from "./Login";
import Chat from "./Chat";
import "./App.css";

export default function App() {
  const [user, setUser] = useState("");
  return user ? <Chat user={user} onLogout={() => setUser("")} /> : <Login onLogin={setUser} />;
}
