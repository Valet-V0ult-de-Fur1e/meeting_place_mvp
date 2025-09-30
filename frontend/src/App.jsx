import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { FaMicrophone, FaMicrophoneSlash, FaVideo, FaVideoSlash, FaSignOutAlt } from "react-icons/fa";

const SIGNALING_URL = import.meta.env.VITE_SIGNALING_URL || "http://localhost:3000";
const socket = io(SIGNALING_URL, { transports: ["websocket", "polling"] });

export default function App() {
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const previewVideo = useRef(null);
  const audioCanvas = useRef(null);
  const pcRef = useRef(null);

  const [joined, setJoined] = useState(false);
  const [connected, setConnected] = useState(false);

  const [showLocal, setShowLocal] = useState(true);
  const [showRemote, setShowRemote] = useState(true);

  const [previewVideoStream, setPreviewVideoStream] = useState(null);
  const [previewAudioStream, setPreviewAudioStream] = useState(null);
  const [stream, setStream] = useState(null);

  const [remoteStream, setRemoteStream] = useState(null);
  const [micMuted, setMicMuted] = useState(false);

  const room = "demo";

  // --- Socket.IO & signaling
  useEffect(() => {
    socket.on("new-peer", async (id) => {
      if (!pcRef.current) return;
      await createOffer(id);
    });

    socket.on("signal", async ({ from, data }) => {
      const pc = pcRef.current;
      if (!pc) return;

      if (data.sdp) {
        const desc = new RTCSessionDescription(data.sdp);
        if (desc.type === "offer") {
          await pc.setRemoteDescription(desc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("signal", { room, to: from, data: { sdp: answer } });
        } else if (desc.type === "answer") {
          if (pc.signalingState !== "stable") {
            await pc.setRemoteDescription(desc);
          }
        }
      } else if (data.candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (err) {
          console.error("ICE error:", err);
        }
      }
    });
  }, []);

  // --- Video Test
  const testVideo = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video: true });
      setPreviewVideoStream(mediaStream);
      if (previewVideo.current) previewVideo.current.srcObject = mediaStream;
    } catch {
      alert("Не удалось получить доступ к камере");
    }
  };

  // --- Audio Test с визуализацией
  const testAudio = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setPreviewAudioStream(mediaStream);
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(mediaStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      visualizeAudio(analyser);
    } catch {
      alert("Не удалось получить доступ к микрофону");
    }
  };

  const visualizeAudio = (analyser) => {
    const canvas = audioCanvas.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      requestAnimationFrame(draw);
      analyser.getByteFrequencyData(dataArray);

      ctx.fillStyle = "#e5e7eb"; // серый фон
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const barWidth = (canvas.width / bufferLength) * 2.5;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const barHeight = (dataArray[i] / 255) * canvas.height;
        ctx.fillStyle = `rgb(${barHeight + 100}, 150, 100)`;
        ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
        x += barWidth + 1;
      }
    };

    draw();
  };

  // --- PeerConnection
  const initPeerConnection = async (localStream) => {
    if (pcRef.current) return pcRef.current;

    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) socket.emit("signal", { room, to: room, data: { candidate: e.candidate } });
    };

    pc.ontrack = (e) => {
      setRemoteStream(e.streams[0]);
      if (showRemote && remoteVideo.current) remoteVideo.current.srcObject = e.streams[0];
    };

    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
    return pc;
  };

  const joinRoom = async () => {
    const finalStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    setStream(finalStream);
    if (localVideo.current) localVideo.current.srcObject = finalStream;

    await initPeerConnection(finalStream);
    socket.emit("join", room);

    setJoined(true);
    setConnected(true);
  };

  const leaveCall = () => {
    if (pcRef.current) pcRef.current.close();
    [stream, previewVideoStream, previewAudioStream].forEach((s) => s?.getTracks().forEach((t) => t.stop()));

    setStream(null);
    setPreviewVideoStream(null);
    setPreviewAudioStream(null);
    setRemoteStream(null);
    setJoined(false);
    setConnected(false);
    pcRef.current = null;

    [localVideo, remoteVideo, previewVideo].forEach((v) => {
      if (v.current) v.current.srcObject = null;
    });
  };

  const toggleMic = () => {
    if (!stream) return;
    stream.getAudioTracks().forEach((track) => (track.enabled = micMuted));
    setMicMuted(!micMuted);
  };

  const toggleVideo = () => {
    if (!stream) return;
    stream.getVideoTracks().forEach((track) => (track.enabled = !showLocal));
    setShowLocal(!showLocal);
  };

  const toggleRemoteVideo = () => {
    if (!remoteVideo.current) return;
    if (showRemote) remoteVideo.current.srcObject = null;
    else remoteVideo.current.srcObject = remoteStream;
    setShowRemote(!showRemote);
  };

  const createOffer = async (to) => {
    if (!pcRef.current) return;
    const offer = await pcRef.current.createOffer();
    await pcRef.current.setLocalDescription(offer);
    socket.emit("signal", { room, to, data: { sdp: offer } });
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br from-gray-100 to-gray-200 gap-6 p-4">
      {!joined ? (
        <div className="flex flex-col items-center gap-6 bg-white p-6 rounded-2xl shadow-xl w-96">
          <h1 className="text-3xl font-bold text-gray-800">Join Video Call</h1>
          <video ref={previewVideo} autoPlay playsInline muted className="w-full h-48 bg-black rounded-xl shadow-md" />
          <canvas ref={audioCanvas} width="280" height="60" className="mt-2 border border-gray-300 rounded-xl" />

          <div className="flex flex-col gap-3 w-full">
            <button onClick={testVideo} className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-500 text-white rounded-xl hover:bg-blue-600 transition">
              <FaVideo /> Test Video
            </button>
            <button onClick={testAudio} className="flex items-center justify-center gap-2 px-4 py-2 bg-purple-500 text-white rounded-xl hover:bg-purple-600 transition">
              <FaMicrophone /> Test Audio
            </button>
            <button onClick={joinRoom} className="flex items-center justify-center gap-2 px-4 py-2 bg-green-500 text-white rounded-xl hover:bg-green-600 transition">
              Join Call
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-6 w-full">
          {connected && (
            <div className="mb-2 px-4 py-1 bg-green-200 text-green-800 rounded-xl font-semibold">
              Вы подключены к комнате!
            </div>
          )}

          <div className="flex gap-4 mb-4 flex-wrap justify-center">
            <button onClick={toggleVideo} className="flex items-center gap-2 px-4 py-2 bg-gray-500 text-white rounded-xl hover:bg-gray-600 transition">
              {showLocal ? <FaVideo /> : <FaVideoSlash />} {showLocal ? "Hide My Video" : "Show My Video"}
            </button>
            <button onClick={toggleRemoteVideo} className="flex items-center gap-2 px-4 py-2 bg-gray-500 text-white rounded-xl hover:bg-gray-600 transition">
              {showRemote ? "Hide Remote Video" : "Show Remote Video"}
            </button>
            <button onClick={toggleMic} className="flex items-center gap-2 px-4 py-2 bg-yellow-500 text-white rounded-xl hover:bg-yellow-600 transition">
              {micMuted ? <FaMicrophone /> : <FaMicrophoneSlash />} {micMuted ? "Unmute Mic" : "Mute Mic"}
            </button>
            <button onClick={leaveCall} className="flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-xl hover:bg-red-600 transition">
              <FaSignOutAlt /> Leave Call
            </button>
          </div>

          <div className="flex gap-6 flex-wrap justify-center">
            {showLocal && <video ref={localVideo} autoPlay playsInline muted className="w-72 h-56 bg-black rounded-2xl shadow-xl" />}
            {showRemote && <video ref={remoteVideo} autoPlay playsInline className="w-72 h-56 bg-black rounded-2xl shadow-xl" />}
          </div>
        </div>
      )}
    </div>
  );
}
