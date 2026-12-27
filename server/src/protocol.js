// The one binary message a driving client sends, 29 bytes. web/net.js writes the same layout.
export const MOVE_BYTES = 29;
export const FLAG = { brake: 1, handbrake: 2, reverse: 4, air: 8, teleport: 16 };

export function readMove(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== MOVE_BYTES) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const m = {
    t: v.getUint32(0), x: v.getFloat32(4), y: v.getFloat32(8), z: v.getFloat32(12),
    yaw: v.getInt16(16), pitch: v.getInt16(18), roll: v.getInt16(20),      // angle / PI * 32767
    vx: v.getInt16(22), vz: v.getInt16(24),                               // cm/s, world axes
    steer: v.getInt8(26), flags: v.getUint8(27), fix: v.getUint8(28),
  };
  return Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.z) ? m : null;
}
