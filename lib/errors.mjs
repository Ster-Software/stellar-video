export class VideoError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
