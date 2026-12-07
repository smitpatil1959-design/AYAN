import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
export function ConnectionStatus() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    addEventListener("online", update);
    addEventListener("offline", update);
    return () => {
      removeEventListener("online", update);
      removeEventListener("offline", update);
    };
  }, []);
  return online ? null : (
    <p className="ws-connection-status" role="status">
      <WifiOff size={16} />
      You're offline. Unsaved inputs stay in this tab; live checks and saved
      data need a connection. Recheck before travelling.
    </p>
  );
}
