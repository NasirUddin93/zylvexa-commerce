import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { AppConfigService } from '../../config/app-config.service';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** SMTP adapter. Development uses Mailpit (http://localhost:8025). */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;

  constructor(private readonly config: AppConfigService) {
    const user = config.get('SMTP_USER');
    this.transporter = nodemailer.createTransport({
      host: config.get('SMTP_HOST'),
      port: config.get('SMTP_PORT'),
      secure: config.get('SMTP_PORT') === 465,
      // Never send the password over a connection that is not encrypted.
      requireTLS: !!user,
      auth: user ? { user, pass: config.get('SMTP_PASSWORD') } : undefined,
    });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transporter.sendMail({ from: this.config.get('SMTP_FROM'), ...message });
    this.logger.log(`Email "${message.subject}" sent`);
  }
}
