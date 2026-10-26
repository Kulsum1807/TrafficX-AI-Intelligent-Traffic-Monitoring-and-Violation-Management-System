import { Server } from "socket.io";
import { verifyToken } from "../middleware/auth.js";

export function initSocket(httpServer, clientOrigin) {
  const io = new Server(httpServer, {
    cors: { origin: clientOrigin, methods: ["GET", "POST", "PATCH"] },
  });

  // Only logged-in users receive live updates.
  io.use((socket, next) => {
    try {
      socket.user = verifyToken(socket.handshake.auth?.token || "");
      next();
    } catch {
      next(new Error("Authentication required"));
    }
  });

  io.on("connection", (socket) => {
    console.log(`[socket] client connected: ${socket.id}`);
    socket.on("disconnect", () => {
      console.log(`[socket] client disconnected: ${socket.id}`);
    });
  });

  return io;
}
