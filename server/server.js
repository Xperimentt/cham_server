const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*", // Allow all for dev, restrict in prod
        methods: ["GET", "POST"]
    }
});

let waitingUser = null;
const activeRooms = new Map(); // socketId -> roomId

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join', () => {
        // If user is already waiting, don't do anything
        if (waitingUser === socket) return;

        if (waitingUser) {
            // Pair found
            const partner = waitingUser;
            waitingUser = null;

            const roomId = socket.id + '#' + partner.id;

            // Join both to room
            socket.join(roomId);
            partner.join(roomId);

            // Track rooms
            activeRooms.set(socket.id, roomId);
            activeRooms.set(partner.id, roomId);

            // Notify both
            io.to(roomId).emit('paired', { roomId });

            console.log(`Paired ${socket.id} and ${partner.id} in room ${roomId}`);
        } else {
            // Add to queue
            waitingUser = socket;
            socket.emit('waiting');
            console.log(`User ${socket.id} waiting`);
        }
    });

    socket.on('sendMessage', ({ roomId, message }) => {
        socket.to(roomId).emit('message', { sender: 'stranger', text: message });
    });

    socket.on('typing', ({ roomId }) => {
        socket.to(roomId).emit('typing');
    });

    socket.on('next', () => {
        const roomId = activeRooms.get(socket.id);
        if (roomId) {
            socket.to(roomId).emit('partnerDisconnected');
            socket.leave(roomId);
            activeRooms.delete(socket.id);
        }
        if (waitingUser === socket) {
            waitingUser = null;
        }
        // Client will emit 'join' immediately after to find new partner
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);

        if (waitingUser === socket) {
            waitingUser = null;
        }

        const roomId = activeRooms.get(socket.id);
        if (roomId) {
            socket.to(roomId).emit('partnerDisconnected');
            activeRooms.delete(socket.id);
        }
    });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
