import { useState } from "react";
import Login from "./pages/Login.tsx";
import Chat from "./pages/Chat.tsx";
import "./App.css";

export default function App() {
  const [user, setUser] = useState("");
  return user ? (
    <Chat user={user} onLogout={() => setUser("")} />
  ) : (
    <Login onLogin={setUser} />
  );
}
