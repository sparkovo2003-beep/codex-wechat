export type SavedAuth = {
  botToken: string;
  accountId: string;
  apiBaseUrl: string;
};

export type LoginStartResponse = {
  qrcode: string;
  qrcode_img_content: string;
};

export type LoginStatusResponse = {
  status:
    | "wait"
    | "scaned"
    | "confirmed"
    | "expired"
    | "scaned_but_redirect";
  bot_token?: string;
  ilink_bot_id?: string;
  baseurl?: string;
};

export type GetConfigResponse = {
  ret?: number;
  errcode?: number;
  errmsg?: string;
  send_typing_available?: boolean;
  typing_ticket?: string;
};

export const UploadMediaType = {
  IMAGE: 1,
  FILE: 3,
} as const;

export type GetUploadUrlResponse = {
  ret?: number;
  errcode?: number;
  errmsg?: string;
  upload_param?: string;
  upload_full_url?: string;
};

export type GetUpdatesResponse = {
  ret?: number;
  errcode?: number;
  errmsg?: string;
  msgs?: unknown[];
  get_updates_buf?: string;
  longpolling_timeout_ms?: number;
};

export type WeixinMessage = {
  from_user_id?: string;
  to_user_id?: string;
  context_token?: string;
  item_list?: Array<{
    type?: number;
    text_item?: {
      text?: string;
    };
    image_item?: {
      media?: {
        encrypt_query_param?: string;
        aes_key?: string;
        encrypt_type?: number;
      };
      mid_size?: number;
    };
    file_item?: {
      media?: {
        encrypt_query_param?: string;
        aes_key?: string;
        encrypt_type?: number;
      };
      file_name?: string;
      len?: string;
    };
  }>;
};
