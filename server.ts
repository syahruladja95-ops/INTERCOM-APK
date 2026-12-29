import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import {fileURLToPath} from 'url';
import {WebSocketServer, WebSocket} from 'ws';
import {createServer as createViteServer} from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RoomMember {
  id: string;
  name: string;
  bike: string;
  ws: WebSocket;
  speaking: boolean;
  inVoiceCall: boolean;
  muted: boolean;
  joinedAt: number;
  location?: {
    lat: number;
    lng: number;
    speedKmh?: number;
    heading?: number | null;
    updatedAt: number;
  };
}

interface StoredMessage {
  id: string;
  room: string;
  senderId: string;
  senderName: string;
  senderBike?: string;
  kind: 'text' | 'voice' | 'location' | 'route' | 'music' | 'system';
  text?: string;
  audioDataUrl?: string;
  audioDurationSec?: number;
  location?: {lat: number; lng: number; label?: string};
  route?: {
    destinationName: string;
    lat: number;
    lng: number;
    distanceMeters: number;
    durationMillis: number;
    travelMode: 'TWO_WHEELER' | 'DRIVING';
  };
  music?: {
    title: string;
    subtitle: string;
    url?: string;
    youtubeId?: string;
    platform: 'youtube-music' | 'youtube' | 'ambient';
    ambientPresetIndex?: number;
  };
  timestamp: number;
}

const MAX_HISTORY_PER_ROOM = 60;
const MAX_VOICE_BYTES = 1_500_000;

const rooms = new Map<string, Map<string, RoomMember>>();
const roomHistory = new Map<string, StoredMessage[]>();

function ensureRoom(roomCode: string) {
  const normalized = roomCode.trim().toUpperCase().replace(/[^A-Z0-9-_]/g, '').slice(0, 24);
  if (!normalized) return '';
  if (!rooms.has(normalized)) {
    rooms.set(normalized, new Map());
  }
  if (!roomHistory.has(normalized)) {
    roomHistory.set(normalized, []);
  }
  return normalized;
}

function broadcastToRoom(roomCode: string, payload: unknown, excludeId?: string) {
  const members = rooms.get(roomCode);
  if (!members) return;
  const serialized = JSON.stringify(payload);
  for (const [memberId, member] of members.entries()) {
    if (excludeId && memberId === excludeId) continue;
    if (member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(serialized);
    }
  }
}

function serializeMembers(roomCode: string) {
  const members = rooms.get(roomCode);
  if (!members) return [];
  return Array.from(members.values()).map((m) => ({
    id: m.id,
    name: m.name,
    bike: m.bike,
    speaking: m.speaking,
    inVoiceCall: m.inVoiceCall,
    muted: m.muted,
    joinedAt: m.joinedAt,
    location: m.location,
  }));
}

function pushMessage(roomCode: string, message: StoredMessage) {
  const history = roomHistory.get(roomCode) ?? [];
  history.push(message);
  if (history.length > MAX_HISTORY_PER_ROOM) {
    history.splice(0, history.length - MAX_HISTORY_PER_ROOM);
  }
  roomHistory.set(roomCode, history);
}

// Rooms are created on demand when riders create or join a room code.

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, uptime: process.uptime()});
  });

  app.get('/version.json', (_req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    const versionFile = path.resolve(__dirname, 'dist', 'version.json');
    if (fs.existsSync(versionFile)) {
      res.type('application/json').sendFile(versionFile);
      return;
    }
    res.json({buildId: 'dev', builtAt: new Date().toISOString()});
  });

  const resolvePublicBaseUrl = (req: express.Request) => {
    if (process.env.APP_URL) {
      return process.env.APP_URL.replace(/\/+$/, '');
    }
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : req.protocol || 'https';
    const hostHeader = req.headers['x-forwarded-host'];
    const host = typeof hostHeader === 'string' ? hostHeader.split(',')[0].trim() : req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  };

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res
      .type('text/plain')
      .send(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const lastmod = new Date().toISOString().slice(0, 10);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
    res.type('application/xml').send(xml);
  });

  app.get('/api/rooms', (_req, res) => {
    const summary = Array.from(rooms.keys()).map((code) => ({
      code,
      onlineCount: rooms.get(code)?.size ?? 0,
      messageCount: roomHistory.get(code)?.length ?? 0,
    }));
    res.json({rooms: summary});
  });

  app.get('/api/youtube/search', async (req, res) => {
    const rawQuery = String(req.query.q ?? '').trim().slice(0, 100);
    if (!rawQuery) {
      res.status(400).json({results: [], error: 'Kata kunci pencarian kosong.'});
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const targetUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(rawQuery)}&hl=id&gl=ID`;
      const response = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
        },
      });
      if (!response.ok) {
        res.status(502).json({results: [], error: 'Gagal menghubungi pencarian YouTube.'});
        return;
      }

      const html = await response.text();
      const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
      if (!match) {
        res.json({results: []});
        return;
      }

      const data = JSON.parse(match[1]) as {
        contents?: {
          twoColumnSearchResultsRenderer?: {
            primaryContents?: {
              sectionListRenderer?: {
                contents?: Array<{
                  itemSectionRenderer?: {
                    contents?: Array<{
                      videoRenderer?: {
                        videoId?: string;
                        title?: {runs?: Array<{text?: string}>; simpleText?: string};
                        ownerText?: {runs?: Array<{text?: string}>};
                        longBylineText?: {runs?: Array<{text?: string}>};
                        lengthText?: {simpleText?: string};
                        thumbnail?: {thumbnails?: Array<{url?: string}>};
                      };
                    }>;
                  };
                }>;
              };
            };
          };
        };
      };

      const sections =
        data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents ?? [];

      const results: Array<{
        videoId: string;
        title: string;
        channel: string;
        duration: string;
        thumbnail: string;
      }> = [];
      const seen = new Set<string>();

      for (const section of sections) {
        for (const item of section.itemSectionRenderer?.contents ?? []) {
          const v = item.videoRenderer;
          if (!v?.videoId || !/^[a-zA-Z0-9_-]{11}$/.test(v.videoId)) continue;
          if (seen.has(v.videoId)) continue;
          seen.add(v.videoId);

          const title = (
            v.title?.runs?.map((r) => r.text ?? '').join('') ||
            v.title?.simpleText ||
            ''
          )
            .trim()
            .slice(0, 120);
          if (!title) continue;

          const channel = (
            v.ownerText?.runs?.[0]?.text ||
            v.longBylineText?.runs?.[0]?.text ||
            'YouTube'
          )
            .trim()
            .slice(0, 60);

          const duration = (v.lengthText?.simpleText || 'LIVE').trim().slice(0, 16);
          const thumbs = v.thumbnail?.thumbnails ?? [];
          const rawThumb = thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || '';
          const thumbnail = rawThumb.startsWith('https://')
            ? rawThumb
            : `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`;

          results.push({videoId: v.videoId, title, channel, duration, thumbnail});
          if (results.length >= 12) break;
        }
        if (results.length >= 12) break;
      }

      res.json({results});
    } catch {
      res.status(502).json({results: [], error: 'Pencarian sedang sibuk. Coba tempel link YouTube langsung.'});
    } finally {
      clearTimeout(timeout);
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({noServer: true, maxPayload: 2 * 1024 * 1024});

  server.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (pathname !== '/ws') return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  // Periodic WebSocket keep-alive ping prevents mobile carrier NAT & proxy idle disconnects over long distances
  const wsPingInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    });
  }, 25000);
  wss.on('close', () => clearInterval(wsPingInterval));

  wss.on('connection', (ws) => {
    let currentRoom: string | null = null;
    let currentMemberId: string | null = null;
    let currentName = 'Rider';
    let currentBike = 'Motor';

    const leaveCurrentRoom = () => {
      if (!currentRoom || !currentMemberId) return;
      const members = rooms.get(currentRoom);
      if (members) {
        members.delete(currentMemberId);
        broadcastToRoom(currentRoom, {
          type: 'presence',
          room: currentRoom,
          members: serializeMembers(currentRoom),
        });
      }
      currentRoom = null;
    };

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(data.type ?? '');

      if (type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({type: 'pong', ts: Date.now()}));
        }
        return;
      }

      if (type === 'join') {
        leaveCurrentRoom();
        const roomCode = ensureRoom(String(data.room ?? ''));
        if (!roomCode) return;
        currentMemberId = String(data.memberId ?? `r_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`).slice(0, 48);
        currentName = String(data.name ?? 'Rider').trim().slice(0, 32) || 'Rider';
        currentBike = String(data.bike ?? 'Motor').trim().slice(0, 32) || 'Motor';
        currentRoom = roomCode;

        const members = rooms.get(roomCode)!;
        members.set(currentMemberId, {
          id: currentMemberId,
          name: currentName,
          bike: currentBike,
          ws,
          speaking: false,
          inVoiceCall: false,
          muted: false,
          joinedAt: Date.now(),
        });

        ws.send(
          JSON.stringify({
            type: 'joined',
            room: roomCode,
            memberId: currentMemberId,
            members: serializeMembers(roomCode),
            history: roomHistory.get(roomCode) ?? [],
          })
        );

        broadcastToRoom(
          roomCode,
          {
            type: 'presence',
            room: roomCode,
            members: serializeMembers(roomCode),
          },
          currentMemberId
        );
        return;
      }

      if (!currentRoom || !currentMemberId) return;

      if (type === 'speaking') {
        const members = rooms.get(currentRoom);
        const self = members?.get(currentMemberId);
        if (self) {
          self.speaking = Boolean(data.speaking);
          broadcastToRoom(currentRoom, {
            type: 'presence',
            room: currentRoom,
            members: serializeMembers(currentRoom),
          });
        }
        return;
      }

      if (type === 'voice_state') {
        const members = rooms.get(currentRoom);
        const self = members?.get(currentMemberId);
        if (self) {
          self.inVoiceCall = Boolean(data.inVoiceCall);
          self.muted = Boolean(data.muted);
          if (!self.inVoiceCall || self.muted) {
            self.speaking = false;
          }
          broadcastToRoom(currentRoom, {
            type: 'presence',
            room: currentRoom,
            members: serializeMembers(currentRoom),
          });
        }
        return;
      }

      if (type === 'rtc_request_offer') {
        const targetId = String(data.to ?? '').slice(0, 48);
        if (!targetId || targetId === currentMemberId) return;
        const target = rooms.get(currentRoom)?.get(targetId);
        if (!target || target.ws.readyState !== WebSocket.OPEN) return;
        target.ws.send(
          JSON.stringify({
            type: 'rtc_request_offer',
            from: currentMemberId,
          })
        );
        return;
      }

      if (type === 'rtc_offer' || type === 'rtc_answer' || type === 'rtc_ice') {
        const targetId = String(data.to ?? '').slice(0, 48);
        if (!targetId || targetId === currentMemberId) return;
        const target = rooms.get(currentRoom)?.get(targetId);
        if (!target || target.ws.readyState !== WebSocket.OPEN) return;

        if (type === 'rtc_ice') {
          if (data.candidate == null || typeof data.candidate !== 'object') return;
          target.ws.send(
            JSON.stringify({
              type,
              from: currentMemberId,
              candidate: data.candidate,
            })
          );
        } else {
          if (data.sdp == null || typeof data.sdp !== 'object') return;
          target.ws.send(
            JSON.stringify({
              type,
              from: currentMemberId,
              sdp: data.sdp,
            })
          );
        }
        return;
      }

      if (type === 'live_audio') {
        const pcm = typeof data.pcm === 'string' ? data.pcm : '';
        const sampleRate = Number(data.sampleRate ?? 16000);
        if (!pcm || pcm.length > 24000) return;
        if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 48000) return;
        const members = rooms.get(currentRoom);
        const self = members?.get(currentMemberId);
        if (!members || !self || self.muted) return;
        if (!self.inVoiceCall) {
          self.inVoiceCall = true;
          broadcastToRoom(currentRoom, {
            type: 'presence',
            room: currentRoom,
            members: serializeMembers(currentRoom),
          });
        }
        const payload = JSON.stringify({
          type: 'live_audio',
          from: currentMemberId,
          sampleRate: Math.round(sampleRate),
          pcm,
        });
        for (const [memberId, member] of members.entries()) {
          if (memberId === currentMemberId) continue;
          if (!member.inVoiceCall) continue;
          if (member.ws.readyState === WebSocket.OPEN) {
            member.ws.send(payload);
          }
        }
        return;
      }

      if (type === 'text') {
        const text = String(data.text ?? '').trim().slice(0, 500);
        if (!text) return;
        const message: StoredMessage = {
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          room: currentRoom,
          senderId: currentMemberId,
          senderName: currentName,
          senderBike: currentBike,
          kind: 'text',
          text,
          timestamp: Date.now(),
        };
        pushMessage(currentRoom, message);
        broadcastToRoom(currentRoom, {type: 'message', message});
        return;
      }

      if (type === 'location') {
        const loc = data.location as {lat?: unknown; lng?: unknown; label?: unknown} | undefined;
        const lat = Number(loc?.lat);
        const lng = Number(loc?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const message: StoredMessage = {
          id: `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          room: currentRoom,
          senderId: currentMemberId,
          senderName: currentName,
          senderBike: currentBike,
          kind: 'location',
          text: String(loc?.label ?? 'Berbagi lokasi saat ini').slice(0, 120),
          location: {lat, lng, label: String(loc?.label ?? 'Lokasi Pengendara').slice(0, 80)},
          timestamp: Date.now(),
        };
        pushMessage(currentRoom, message);
        broadcastToRoom(currentRoom, {type: 'message', message});
        return;
      }

      if (type === 'location_update') {
        const loc = data.location as
          | {lat?: unknown; lng?: unknown; speedKmh?: unknown; heading?: unknown}
          | undefined;
        const lat = Number(loc?.lat);
        const lng = Number(loc?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const members = rooms.get(currentRoom);
        const self = members?.get(currentMemberId);
        if (self) {
          self.location = {
            lat,
            lng,
            speedKmh: Number.isFinite(Number(loc?.speedKmh))
              ? Math.max(0, Math.min(350, Math.round(Number(loc?.speedKmh))))
              : 0,
            heading:
              loc?.heading != null && Number.isFinite(Number(loc?.heading))
                ? Math.round(Number(loc?.heading))
                : null,
            updatedAt: Date.now(),
          };
          broadcastToRoom(currentRoom, {
            type: 'presence',
            room: currentRoom,
            members: serializeMembers(currentRoom),
          });
        }
        return;
      }

      if (type === 'route') {
        const r = data.route as
          | {
              destinationName?: unknown;
              lat?: unknown;
              lng?: unknown;
              distanceMeters?: unknown;
              durationMillis?: unknown;
              travelMode?: unknown;
            }
          | undefined;
        const lat = Number(r?.lat);
        const lng = Number(r?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const destinationName = String(r?.destinationName ?? 'Tujuan Bersama').trim().slice(0, 80);
        const travelMode = r?.travelMode === 'DRIVING' ? 'DRIVING' : 'TWO_WHEELER';
        const message: StoredMessage = {
          id: `rte_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          room: currentRoom,
          senderId: currentMemberId,
          senderName: currentName,
          senderBike: currentBike,
          kind: 'route',
          text: `Berbagi rute ke ${destinationName}`,
          route: {
            destinationName,
            lat,
            lng,
            distanceMeters: Math.max(0, Number(r?.distanceMeters ?? 0) || 0),
            durationMillis: Math.max(0, Number(r?.durationMillis ?? 0) || 0),
            travelMode,
          },
          timestamp: Date.now(),
        };
        pushMessage(currentRoom, message);
        broadcastToRoom(currentRoom, {type: 'message', message});
        return;
      }

      if (type === 'music') {
        const m = data.music as
          | {
              title?: unknown;
              subtitle?: unknown;
              url?: unknown;
              youtubeId?: unknown;
              platform?: unknown;
              ambientPresetIndex?: unknown;
            }
          | undefined;
        const title = String(m?.title ?? '').trim().slice(0, 80);
        if (!title) return;
        const platform =
          m?.platform === 'ambient' || m?.platform === 'youtube-music'
            ? m.platform
            : 'youtube';
        const rawUrl = m?.url ? String(m.url).trim().slice(0, 300) : undefined;
        const safeUrl =
          rawUrl && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://'))
            ? rawUrl
            : undefined;
        const youtubeId =
          m?.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(String(m.youtubeId))
            ? String(m.youtubeId)
            : undefined;
        const ambientPresetIndex =
          m?.ambientPresetIndex != null && Number.isFinite(Number(m.ambientPresetIndex))
            ? Math.max(0, Math.min(10, Math.floor(Number(m.ambientPresetIndex))))
            : undefined;
        const message: StoredMessage = {
          id: `mus_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          room: currentRoom,
          senderId: currentMemberId,
          senderName: currentName,
          senderBike: currentBike,
          kind: 'music',
          text: `Berbagi musik: ${title}`,
          music: {
            title,
            subtitle: String(m?.subtitle ?? '').trim().slice(0, 80),
            url: safeUrl,
            youtubeId,
            platform,
            ambientPresetIndex,
          },
          timestamp: Date.now(),
        };
        pushMessage(currentRoom, message);
        broadcastToRoom(currentRoom, {type: 'message', message});
        return;
      }

      if (type === 'voice') {
        const audioDataUrl = String(data.audioDataUrl ?? '');
        if (!audioDataUrl.startsWith('data:audio/') || audioDataUrl.length > MAX_VOICE_BYTES) {
          return;
        }
        const duration = Math.min(30, Math.max(0.5, Number(data.audioDurationSec ?? 1)));
        const message: StoredMessage = {
          id: `vox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          room: currentRoom,
          senderId: currentMemberId,
          senderName: currentName,
          senderBike: currentBike,
          kind: 'voice',
          audioDataUrl,
          audioDurationSec: duration,
          timestamp: Date.now(),
        };
        pushMessage(currentRoom, message);
        broadcastToRoom(currentRoom, {type: 'message', message});
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`MotoLink server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MotoLink server:', err);
  process.exit(1);
});
