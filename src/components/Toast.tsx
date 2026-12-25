import React, { useEffect } from "react";
import { Box, Text } from "ink";
import { printable, wrapCells } from "../lib/text.js";
import {
  COLOR_INFO,
  COLOR_SUCCESS,
  COLOR_ERROR,
  COLOR_WARNING,
  TOAST_ICONS,
} from "../theme.js";

export interface ToastMessage {
  id: number;
  text: string;
  type: "info" | "success" | "error" | "warning";
}

interface ToastProps {
  messages: ToastMessage[];
  width: number;
  onExpire: (id: number) => void;
}

const ICON_WIDTH = 4;

/** A toast's text, wrapped so all of it can be read. */
export function toastLines(text: string, width: number): string[] {
  return wrapCells(printable(text), width - ICON_WIDTH);
}

const COLORS: Record<ToastMessage["type"], string> = {
  info: COLOR_INFO,
  success: COLOR_SUCCESS,
  error: COLOR_ERROR,
  warning: COLOR_WARNING,
};

export function Toast({ messages, width, onExpire }: ToastProps) {
  if (messages.length === 0) return null;

  return (
    <Box flexDirection="column" width={width}>
      {messages.map((msg) => (
        <ToastItem key={msg.id} message={msg} width={width} onExpire={onExpire} />
      ))}
    </Box>
  );
}

function ToastItem({
  message,
  width,
  onExpire,
}: {
  message: ToastMessage;
  width: number;
  onExpire: (id: number) => void;
}) {
  // Problems stay up longer than confirmations
  const duration = message.type === "error" || message.type === "warning" ? 7000 : 3000;
  useEffect(() => {
    const timer = setTimeout(() => onExpire(message.id), duration);
    return () => clearTimeout(timer);
  }, [message.id, duration, onExpire]);

  const icon = TOAST_ICONS[message.type] ?? "\u2139";
  const color = COLORS[message.type];

  return (
    <Box flexDirection="column">
      {toastLines(message.text, width).map((line, i) => (
        <Text key={i} color={color} bold wrap="truncate">
          <Text backgroundColor={color} color="#1f2937">{i === 0 ? ` ${icon} ` : "   "}</Text>
          {" "}{line.padEnd(width - ICON_WIDTH)}
        </Text>
      ))}
    </Box>
  );
}
