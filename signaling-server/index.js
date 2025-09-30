const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*", // для локальной разработки достаточно "*"
    methods: ["GET", "POST"]
  }
});

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join", (room) => {
    socket.join(room);
    socket.to(room).emit("new-peer", socket.id);
  });

  socket.on("signal", ({ room, to, data }) => {
    if (to && to !== room) {
      io.to(to).emit("signal", { from: socket.id, data });
    } else {
      // если to не указан — отправляем всем в комнате кроме себя
      socket.to(room).emit("signal", { from: socket.id, data });
    }
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

server.listen(3000, () => console.log("Signaling server running on http://localhost:3000"));
