import { io } from "socket.io-client";
import { getToken, API_URL } from "../auth";

// Connects only after login (see App.jsx) and sends the JWT with the handshake.
export const socket = io(API_URL, {
  autoConnect: false,
  auth: (cb) => cb({ token: getToken() }),
});
