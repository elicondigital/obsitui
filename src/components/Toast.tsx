import React, { useState, useEffect } from "react";
import { Box, Text } from "ink";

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
  info: "blue",
  success: "green",
  error: "red",
  warning: "yellow",
};

const ICONS: Record<ToastMessage["type"], string> = {
  info: "i",
  success: "v",
  error: "x",
  warning: "!",
};

export function Toast({ messages, onExpire }: ToastProps) {
  if (messages.length === 0) return null;

  // Auto-expire messages after 3 seconds
  return (
    <Box flexDirection="column">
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

  return (
    <Box>
      <Text color={COLORS[message.type]} bold>
        [{ICONS[message.type]}]
      </Text>
      <Text color={COLORS[message.type]}>
        {" "}{message.text}
      </Text>
    </Box>
  );
}
