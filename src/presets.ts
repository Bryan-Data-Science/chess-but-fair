import { defaults, remove } from "./game.ts";
import {
  Crown,
  Castle,
  Timer,
  Lightbulb,
  ShieldCheck,
  ChessKnight,
  Zap,
  Radio,
  Ban,
  GraduationCap,
  Brain,
} from "lucide-react";
export const presets = [
  ["Queen odds", "Start without a queen", Crown, "#ffdf91"],
  ["Knight odds", "Give up one knight", ChessKnight, "#d6ccff"],
  ["Time odds", "1 min vs. 10 min", Timer, "#ffcbac"],
  ["5 hints", "Five best moves", Lightbulb, "#aee9d7"],
  ["Blunder shield", "Catch big mistakes", ShieldCheck, "#c2ddff"],
  ["Rook odds", "Play down a rook", Castle, "#ffdf91"],
  ["Lightning", "10 sec vs. 5 min", Zap, "#ffcbac"],
  ["Assisted human", "Unlimited hints", Brain, "#d6ccff"],
  ["Beat the streamer", "Viewer queue", Radio, "#aee9d7"],
  ["Beginner vs. expert", "Rook and hints", GraduationCap, "#c2ddff"],
  ["Engine veto", "Avoid the best move", Ban, "#ffdf91"],
] as const;
export function preset(i: number) {
  const c = defaults();
  if (i === 0 || i === 1 || i === 5 || i === 9)
    c.fen = remove(c.fen, i === 0 ? "d1" : i === 1 ? "b1" : "a1");
  if (i === 2) c.host.seconds = 60;
  if (i === 6) {
    c.host.seconds = 10;
    c.guest.seconds = 300;
  }
  if ([3, 7, 9].includes(i)) c.guest.uses["Best move"] = i === 7 ? 86400 : 5;
  if (i === 4) c.guest.uses.Shield = 86400;
  if (i === 8) c.title = "Beat the streamer";
  if (i === 10) c.host.veto = 1;
  return c;
}
