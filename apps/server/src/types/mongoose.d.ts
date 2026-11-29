import 'mongoose';

declare module 'mongoose' {
  interface Document {
    isDemo?: boolean;
    createdBy?: any;
    updatedBy?: any;
    deletedAt?: any;
  }
}
