const scripts = new Map<string, Promise<void>>();

export function loadScript(src: string): Promise<void> {
  const old = scripts.get(src);
  if (old) return old;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scripts.delete(src);
      script.remove();
      reject(new Error("This feature could not load. Please try again."));
    };
    document.head.appendChild(script);
  });
  scripts.set(src, promise);
  return promise;
}

export interface LeafletMapInstance {
  setView(center: [number, number], zoom: number): LeafletMapInstance;
  fitBounds(bounds: [number, number][], options?: { padding?: [number, number] }): void;
  invalidateSize(): void;
  remove(): void;
}

export interface LeafletLayerInstance {
  on(event: string, handler: () => void): void;
  addTo(map: LeafletMapInstance): LeafletLayerInstance;
  bindPopup(content: string | HTMLElement): LeafletLayerInstance;
}

export interface LeafletNamespace {
  map(el: HTMLElement, options?: Record<string, unknown>): LeafletMapInstance;
  tileLayer(url: string, options?: Record<string, unknown>): LeafletLayerInstance;
  marker(coords: [number, number], options?: Record<string, unknown>): LeafletLayerInstance;
  divIcon(options: Record<string, unknown>): unknown;
  polyline(points: [number, number][], options?: Record<string, unknown>): LeafletLayerInstance;
  circleMarker(coords: [number, number], options?: Record<string, unknown>): LeafletLayerInstance;
}

export interface GoogleMapsNamespace {
  maps: {
    Map: new (
      el: HTMLElement,
      options: Record<string, unknown>,
    ) => { fitBounds(bounds: unknown): void };
    LatLngBounds: new () => { extend(point: { lat: number; lng: number }): void };
    Marker: new (options: Record<string, unknown>) => unknown;
    Polyline: new (options: Record<string, unknown>) => unknown;
  };
}

export interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature: string;
}

export interface RazorpayInstance {
  open(): void;
}

export type RazorpayConstructor = new (
  options: Record<string, unknown>,
) => RazorpayInstance;

export type QrcodeFactory = (
  typeNumber: number,
  errorCorrectionLevel: string,
) => {
  addData(data: string): void;
  make(): void;
  createDataURL(cellSize?: number, margin?: number): string;
};

declare global {
  interface Window {
    L?: LeafletNamespace;
    google?: GoogleMapsNamespace;
    Razorpay?: RazorpayConstructor;
    qrcode?: QrcodeFactory;
  }
}

export function speak(text: string, language = "en-IN") {
  if (!("speechSynthesis" in window))
    throw new Error("Speech is not supported in this browser.");
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language;
  utterance.rate = 0.9;
  speechSynthesis.speak(utterance);
  return utterance;
}
