import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App.jsx";
import { ChatProvider } from "./store/ChatContext.jsx";
import { BrokerageStatusProvider } from "./store/BrokerageStatusContext.jsx";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 300000, refetchOnWindowFocus: false, retry: 1 } }
});

export default function StorePwaMarketRoutes() {
  return <QueryClientProvider client={queryClient}>
    <ChatProvider>
      <BrokerageStatusProvider><App /></BrokerageStatusProvider>
    </ChatProvider>
  </QueryClientProvider>;
}
