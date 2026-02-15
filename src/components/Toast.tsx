import React, { useEffect } from "react";
import { Box, Text } from "ink";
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
  onExpire: (id: number) => void;
}

const COLORS: Record<ToastMessage["type"], string> = {
  info: COLOR_INFO,
  success: COLOR_SUCCESS,
  error: COLOR_ERROR,
  warning: COLOR_WARNING,
};

export function Toast({ messages, onExpire }: ToastProps) {
  if (messages.length === 0) return null;

  return (
    <Box flexDirection="column" gap={0}>
      {messages.map((msg) => (
        <ToastItem key={msg.id} message={msg} onExpire={onExpire} />
      ))}
    </Box>
  );
}

function ToastItem({
  message,
  onExpire,
}: {
  message: ToastMessage;
  onExpire: (id: number) => void;
}) {
  useEffect(() => {
    const timer = setTimeout(() => onExpire(message.id), 3000);
    return () => clearTimeout(timer);
  }, [message.id, onExpire]);

  const icon = TOAST_ICONS[message.type] ?? "\u2139";
  const color = COLORS[message.type];

  return (
    <Box>
      <Text backgroundColor={color} color="#1f2937" bold>
        {` ${icon} `}
      </Text>
      <Text color={color} bold>
        {` ${message.text} `}
      </Text>
    </Box>
  );
}
