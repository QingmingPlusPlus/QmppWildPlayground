import type { NextConfig } from "next";

const devHost = process.env.CARD_GAME_DEV_HOST?.trim();

const nextConfig: NextConfig = {
  allowedDevOrigins: devHost ? [devHost] : [],
};

export default nextConfig;
