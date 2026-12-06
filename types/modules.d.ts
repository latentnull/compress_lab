declare module "upng-js" {
  const UPNG: { encode(imgs: ArrayBuffer[], w: number, h: number, cnum: number): ArrayBuffer };
  export default UPNG;
}

declare module "utif" {
  interface IFD { width: number; height: number; [key: string]: unknown }
  const UTIF: {
    decode(buf: ArrayBuffer): IFD[];
    decodeImage(buf: ArrayBuffer, ifd: IFD): void;
    toRGBA8(ifd: IFD): Uint8Array;
  };
  export default UTIF;
}

declare module "libheif-js/wasm-bundle" {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    display(
      target: { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number },
      cb: (d: { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } | null) => void,
    ): void;
    free?(): void;
  }
  const libheif: { HeifDecoder: new () => { decode(b: Uint8Array): HeifImage[] } };
  export default libheif;
}
