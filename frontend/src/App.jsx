import { useEffect, useState } from "react";

import Dashboard from "./pages/Dashboard";
import Login from "./pages/Login";
import { socket } from "./api/socket";
import { clearSession, setUnauthorizedHandler } from "./auth";

export default function App() {
  /*
    The JWT is kept in memory only (see auth.js), so refreshing the page,
    stopping Vite or closing the tab shows the login screen again.
  */
  const [authenticated, setAuthenticated] = useState(false);

  function handleLogin() {
    socket.connect(); // live updates need the token, so connect after login
    setAuthenticated(true);
  }

  function handleLogout() {
    socket.disconnect();
    clearSession();
    setAuthenticated(false);
  }

  // Expired/invalid token on any request -> back to login.
  useEffect(() => {
    setUnauthorizedHandler(handleLogout);
  }, []);

  if (!authenticated) return <Login onLogin={handleLogin} />;

  return <Dashboard onLogout={handleLogout} />;
}
