"use client";

import React, { useEffect, useRef, useState } from "react";
import { Box, Paper } from "@mui/material";

interface DualScrollWrapperProps {
  children: React.ReactNode;
}

/**
 * Envuelve una tabla ancha con dos barras de desplazamiento horizontal sincronizadas:
 * una superior (siempre accesible sin bajar al final de la tabla) y la inferior nativa.
 */
export default function DualScrollWrapper({ children }: DualScrollWrapperProps) {
  const topScrollRef = useRef<HTMLDivElement | null>(null);
  const bottomScrollRef = useRef<HTMLDivElement | null>(null);
  const syncingRef = useRef<"top" | "bottom" | null>(null);

  const [scrollWidth, setScrollWidth] = useState(0);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const bottom = bottomScrollRef.current;
    if (!bottom) return;

    const measure = () => {
      const sw = bottom.scrollWidth;
      const cw = bottom.clientWidth;
      setScrollWidth(sw);
      setHasOverflow(sw > cw + 1);
    };

    measure();

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(bottom);
    if (bottom.firstElementChild) {
      resizeObserver.observe(bottom.firstElementChild);
    }

    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(bottom, { childList: true, subtree: true });

    window.addEventListener("resize", measure);
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const handleTopScroll = () => {
    if (syncingRef.current === "bottom") {
      syncingRef.current = null;
      return;
    }
    if (topScrollRef.current && bottomScrollRef.current) {
      syncingRef.current = "top";
      bottomScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
    }
  };

  const handleBottomScroll = () => {
    if (syncingRef.current === "top") {
      syncingRef.current = null;
      return;
    }
    if (topScrollRef.current && bottomScrollRef.current) {
      syncingRef.current = "bottom";
      topScrollRef.current.scrollLeft = bottomScrollRef.current.scrollLeft;
    }
  };

  return (
    <Paper elevation={0} sx={{ width: "100%" }}>
      {hasOverflow && (
        <Box
          ref={topScrollRef}
          onScroll={handleTopScroll}
          aria-label="Desplazamiento horizontal superior"
          sx={{
            overflowX: "auto",
            overflowY: "hidden",
            width: "100%",
            mb: 0.75,
            borderRadius: 1,
            bgcolor: "#F8FAFC",
            border: "1px solid #E5EAEF",
            scrollbarWidth: "thin",
            scrollbarColor: "#94A3B8 #F1F5F9",
            "&::-webkit-scrollbar": {
              height: 10,
            },
            "&::-webkit-scrollbar-track": {
              background: "#F1F5F9",
              borderRadius: 6,
            },
            "&::-webkit-scrollbar-thumb": {
              background: "#94A3B8",
              borderRadius: 6,
            },
            "&::-webkit-scrollbar-thumb:hover": {
              background: "#64748B",
            },
          }}
        >
          <Box sx={{ width: scrollWidth, height: 1 }} />
        </Box>
      )}
      <Box
        ref={bottomScrollRef}
        onScroll={handleBottomScroll}
        sx={{
          overflowX: "auto",
          width: "100%",
          scrollbarWidth: "thin",
          scrollbarColor: "#94A3B8 #F1F5F9",
        }}
      >
        {children}
      </Box>
    </Paper>
  );
}
