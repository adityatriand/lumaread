/// <reference types="vite/client" />

// foliate-js ships plain JS; only the parts convertBook.ts uses
declare module "foliate-js/mobi.js" {
  export class MOBI {
    constructor(options: { unzlib: (data: Uint8Array) => Promise<Uint8Array> });
    headers?: { palmdoc?: { encryption?: number } };
    open(file: Blob): Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}
declare module "foliate-js/fb2.js" {
  export function makeFB2(file: Blob): Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}
