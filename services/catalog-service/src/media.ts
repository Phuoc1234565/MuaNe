import { BadRequestException, Injectable, ServiceUnavailableException, UnsupportedMediaTypeException } from '@nestjs/common';
import { Client } from 'minio';
import sharp from 'sharp';
import { imageTypes, maxBytes } from '@muane/contracts';
import { required } from '@muane/nest-common';

export type Upload = { buffer: Buffer; mimetype: string };

function client() {
  return new Client({
    endPoint: '127.0.0.1', port: Number(required('MINIO_PORT')), useSSL: false,
    accessKey: required('MINIO_ACCESS_KEY'), secretKey: required('MINIO_SECRET_KEY'),
    region: 'us-east-1'
  });
}

export async function ensureBucket() {
  const storage = client();
  const bucket = required('MINIO_BUCKET');
  if (!await storage.bucketExists(bucket)) await storage.makeBucket(bucket, 'us-east-1');
}

export async function decode(file: Upload) {
  if (!file?.buffer.length || file.buffer.length > maxBytes || !imageTypes.includes(file.mimetype)) {
    throw new UnsupportedMediaTypeException('Chỉ nhận ảnh JPEG, PNG, WebP tối đa 5 MB.');
  }
  try {
    const image = sharp(file.buffer, { limitInputPixels: 20000000, failOn: 'warning' });
    const info = await image.metadata();
    if ('image/' + info.format !== file.mimetype || (info.pages ?? 1) !== 1) throw new Error();
    return await image.rotate().resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 }).toBuffer();
  } catch {
    throw new BadRequestException('Ảnh hỏng hoặc nội dung không đúng định dạng.');
  }
}

@Injectable()
export class Media {
  private readonly storage = client();
  private readonly bucket = required('MINIO_BUCKET');

  async ready() {
    if (!await this.storage.bucketExists(this.bucket)) throw new Error('Missing bucket');
  }

  async put(key: string, bytes: Buffer) {
    try {
      await this.storage.putObject(this.bucket, key, bytes, bytes.length, { 'Content-Type': 'image/webp' });
    } catch {
      throw new ServiceUnavailableException('Không tải được ảnh lên MinIO.');
    }
  }

  async remove(keys: string[]) {
    if (keys.length) await this.storage.removeObjects(this.bucket, keys)
      .catch(() => console.warn('Media cleanup failed', keys.length));
  }

  async get(key: string) {
    return this.storage.getObject(this.bucket, key).catch(() => {
      throw new ServiceUnavailableException('Không đọc được ảnh.');
    });
  }
}
