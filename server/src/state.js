import { schema, t } from '@colyseus/schema';

// Everything that is shared about a player. Only fields that changed are sent.
export const Player = schema({
  name: t.string(), car: t.string(), on: t.boolean(), slot: t.uint8(),
  t: t.uint32(),                                  // the owner's clock at this position; also acknowledges the move
  fix: t.uint8(),                                 // goes up each time the server refuses a move
  x: t.float32(), y: t.float32(), z: t.float32(),
  yaw: t.int16(), pitch: t.int16(), roll: t.int16(),
  vx: t.int16(), vz: t.int16(), steer: t.int8(), flags: t.uint8(),
});
export const CityState = schema({ players: t.map(Player) });
