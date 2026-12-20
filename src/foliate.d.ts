declare module 'foliate-js/view.js' {
  export function makeBook(file: File | Blob): Promise<any>
}

declare module '*?worker&inline' {
  const WorkerCtor: new () => Worker
  export default WorkerCtor
}
