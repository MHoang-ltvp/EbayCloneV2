const axios = require('axios');
const logger = require('../utils/logger');

/**
 * Service xử lý chatbot tư vấn đơn hàng sử dụng Google Gemini API
 */
class ChatbotService {
  apiKey = 'AIzaSyAHjld_kVXMvvJRHc4ZnP_kSgyCncddaq4';
  apiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';
  maxRetries = 3;
  requestTimeout = 10000; // 10 giây - đủ thời gian cho Gemini API nhưng vẫn hợp lý

  /**
   * Tạo system prompt với thông tin đơn hàng
   */
  createSystemPrompt(orderData) {
    let orderContext = '';

    try {
      // Nếu không có dữ liệu, sử dụng fake data
      const dataToUse = (orderData && Array.isArray(orderData) && orderData.length > 0)
        ? orderData
        : [{
          _id: 'demo_order_001',
          status: 'processing',
          orderDate: new Date(),
          createdAt: new Date(),
          totalPrice: 500000,
          items: [{
            productId: { title: 'Sản phẩm mẫu' },
            quantity: 1,
            unitPrice: 500000
          }],
          payment: { method: 'COD', status: 'pending' },
          shippingInfos: []
        }];

      if (dataToUse && dataToUse.length > 0) {
        orderContext = `
Thông tin đơn hàng của khách hàng:
${dataToUse.map((order, index) => {
          try {
            const itemsList = (order.items && Array.isArray(order.items) && order.items.length > 0)
              ? order.items.map(item => {
                try {
                  const productTitle = item.productId?.title || item.productId?._id?.toString() || 'Sản phẩm';
                  const quantity = item.quantity || 1;
                  const unitPrice = item.unitPrice || 0;
                  return `  - ${productTitle}: ${quantity} x ${unitPrice.toLocaleString('vi-VN')} VNĐ`;
                } catch (itemError) {
                  logger.error(`[Chatbot] Error processing item: ${itemError.message}`);
                  return '  - Sản phẩm: Lỗi đọc thông tin';
                }
              }).join('\n')
              : '  (Chưa có sản phẩm)';

            const orderId = order._id?.toString() || order.id?.toString() || 'N/A';
            const status = this.translateStatus(order.status || 'pending');
            const orderDate = order.orderDate || order.createdAt || new Date();
            const totalPrice = typeof order.totalPrice === 'number' ? order.totalPrice : 0;

            let paymentInfo = '';
            try {
              if (order.payment) {
                const method = order.payment.method || 'N/A';
                const paymentStatus = order.payment.status || 'unknown';
                const statusText = paymentStatus === 'paid' ? 'Đã thanh toán' : paymentStatus === 'pending' ? 'Chờ thanh toán' : 'Thất bại';
                paymentInfo = `\n  - Phương thức thanh toán: ${method}\n  - Trạng thái thanh toán: ${statusText}`;
              }
            } catch (paymentError) {
              logger.error(`[Chatbot] Error processing payment info: ${paymentError.message}`);
            }

            let shippingInfo = '';
            try {
              if (order.shippingInfos && Array.isArray(order.shippingInfos) && order.shippingInfos.length > 0) {
                const trackingNumbers = order.shippingInfos
                  .map(si => si.trackingNumber)
                  .filter(Boolean)
                  .join(', ');
                if (trackingNumbers) {
                  shippingInfo = `\n  - Mã vận đơn: ${trackingNumbers}`;
                }
              }
            } catch (shippingError) {
              logger.error(`[Chatbot] Error processing shipping info: ${shippingError.message}`);
            }

            return `
Đơn hàng ${index + 1}:
  - Mã đơn hàng: ${orderId}
  - Trạng thái: ${status}
  - Ngày đặt: ${new Date(orderDate).toLocaleString('vi-VN')}
  - Tổng tiền: ${totalPrice.toLocaleString('vi-VN')} VNĐ${paymentInfo}${shippingInfo}
  - Sản phẩm:
${itemsList}
`;
          } catch (orderError) {
            logger.error(`[Chatbot] Error processing order ${index}: ${orderError.message}`);
            return `\nĐơn hàng ${index + 1}: Lỗi đọc thông tin đơn hàng\n`;
          }
        }).join('\n')}`;
      } else {
        // Sử dụng fake data khi không có đơn hàng
        const fakeOrder = {
          _id: 'demo_order_001',
          status: 'processing',
          orderDate: new Date(),
          createdAt: new Date(),
          totalPrice: 500000,
          items: [{
            productId: { title: 'Sản phẩm mẫu' },
            quantity: 1,
            unitPrice: 500000
          }],
          payment: { method: 'COD', status: 'pending' },
          shippingInfos: []
        };

        orderContext = `
Thông tin đơn hàng của khách hàng:
Đơn hàng 1 (Dữ liệu mẫu):
  - Mã đơn hàng: ${fakeOrder._id}
  - Trạng thái: ${this.translateStatus(fakeOrder.status)}
  - Ngày đặt: ${new Date(fakeOrder.orderDate).toLocaleString('vi-VN')}
  - Tổng tiền: ${fakeOrder.totalPrice.toLocaleString('vi-VN')} VNĐ
  - Phương thức thanh toán: ${fakeOrder.payment.method}
  - Trạng thái thanh toán: Chờ thanh toán
  - Sản phẩm:
  - ${fakeOrder.items[0].productId.title}: ${fakeOrder.items[0].quantity} x ${fakeOrder.items[0].unitPrice.toLocaleString('vi-VN')} VNĐ
`;
      }
    } catch (error) {
      logger.error(`[Chatbot] Error creating order context: ${error.message}`, error);
      orderContext = 'Khách hàng có đơn hàng nhưng không thể đọc chi tiết.';
    }

    return `Bạn là trợ lý tư vấn đơn hàng thông minh của một hệ thống thương mại điện tử. 
Nhiệm vụ của bạn là trả lời các câu hỏi về đơn hàng một cách thân thiện, chính xác và hữu ích bằng tiếng Việt.

${orderContext}

Hướng dẫn:
- Trả lời bằng tiếng Việt một cách tự nhiên và thân thiện
- Chỉ cung cấp thông tin dựa trên dữ liệu đơn hàng được cung cấp
- Nếu không có thông tin, hãy nói rõ ràng
- Giải thích các trạng thái đơn hàng một cách dễ hiểu
- Đề xuất các bước tiếp theo phù hợp (ví dụ: kiểm tra thanh toán, theo dõi vận chuyển)
- Giữ câu trả lời ngắn gọn, súc tích (tối đa 200 từ)
- Luôn lịch sự và chuyên nghiệp

Trạng thái đơn hàng có thể là:
- pending: Đang chờ thanh toán
- processing: Đang xử lý
- shipping: Đang vận chuyển
- in_transit: Đang trên đường
- out_for_delivery: Đang giao hàng
- delivered: Đã giao hàng thành công
- shipped: Đã xuất kho
- failed: Giao hàng thất bại
- rejected: Đơn hàng bị từ chối
- cancelled: Đơn hàng đã hủy
- returned: Đơn hàng đã trả lại`;
  }

  /**
   * Dịch trạng thái sang tiếng Việt
   */
  translateStatus(status) {
    const statusMap = {
      'pending': 'Đang chờ thanh toán',
      'processing': 'Đang xử lý',
      'shipping': 'Đang vận chuyển',
      'in_transit': 'Đang trên đường',
      'out_for_delivery': 'Đang giao hàng',
      'delivered': 'Đã giao hàng thành công',
      'shipped': 'Đã xuất kho',
      'failed': 'Giao hàng thất bại',
      'rejected': 'Đơn hàng bị từ chối',
      'cancelled': 'Đơn hàng đã hủy',
      'returned': 'Đơn hàng đã trả lại'
    };
    return statusMap[status] || status;
  }

  /**
   * Gọi Google Gemini API với retry logic
   */
  async callGeminiAPI(userMessage, orderData, retryCount = 0) {
    const startTime = Date.now();
    const transactionId = `chatbot_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;

    try {
      logger.info(`[Chatbot] Transaction ID: ${transactionId}, User message: ${userMessage.substring(0, 100)}...`);

      const systemPrompt = this.createSystemPrompt(orderData);
      const fullPrompt = `${systemPrompt}\n\nKhách hàng hỏi: ${userMessage}\n\nHãy trả lời:`;

      const requestBody = {
        contents: [{
          role: 'user',
          parts: [{
            text: fullPrompt
          }]
        }],
        generationConfig: {
          temperature: 0.7,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 500,
        },
        safetySettings: [
          {
            category: 'HARM_CATEGORY_HARASSMENT',
            threshold: 'BLOCK_MEDIUM_AND_ABOVE'
          },
          {
            category: 'HARM_CATEGORY_HATE_SPEECH',
            threshold: 'BLOCK_MEDIUM_AND_ABOVE'
          },
          {
            category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
            threshold: 'BLOCK_MEDIUM_AND_ABOVE'
          },
          {
            category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
            threshold: 'BLOCK_MEDIUM_AND_ABOVE'
          }
        ]
      };

      logger.info(`[Chatbot] Calling Gemini API: ${this.apiUrl}`);
      logger.info(`[Chatbot] API Key: ${this.apiKey.substring(0, 10)}...`);

      // Gọi Gemini API với validateStatus để xử lý tất cả status codes
      const response = await axios.post(
        `${this.apiUrl}?key=${this.apiKey}`,
        requestBody,
        {
          timeout: this.requestTimeout,
          headers: {
            'Content-Type': 'application/json'
          },
          validateStatus: function (status) {
            // Chấp nhận tất cả status codes để xử lý trong code
            return true;
          }
        }
      );

      logger.info(`[Chatbot] Gemini API response status: ${response.status}`);

      const elapsedTime = Date.now() - startTime;

      // Kiểm tra status code - không retry với 4xx errors
      if (response.status >= 400) {
        const errorData = response.data?.error || response.data;
        logger.error(`[Chatbot] API returned error status ${response.status}:`, JSON.stringify(errorData, null, 2));

        // Tạo error object với response để xử lý đúng
        const apiError = new Error(`API Error ${response.status}: ${errorData?.message || response.statusText || 'Unknown error'}`);
        apiError.response = response; // Gán response để có thể check status
        apiError.isApiError = true; // Đánh dấu là API error (không retry)
        throw apiError;
      }

      // Xử lý response từ Gemini API
      let botResponse = 'Xin lỗi, tôi không thể trả lời câu hỏi này lúc này. Vui lòng thử lại sau.';

      if (response.data && response.data.candidates && response.data.candidates.length > 0) {
        const candidate = response.data.candidates[0];
        if (candidate.content && candidate.content.parts && candidate.content.parts.length > 0) {
          botResponse = candidate.content.parts[0].text || botResponse;
        }
      } else {
        logger.warn(`[Chatbot] No candidates in response:`, JSON.stringify(response.data, null, 2));
      }

      logger.info(`[Chatbot] Transaction ID: ${transactionId}, Response time: ${elapsedTime}ms, Success`);

      return {
        success: true,
        response: botResponse,
        transactionId,
        responseTime: elapsedTime
      };

    } catch (error) {
      const elapsedTime = Date.now() - startTime;

      // Log chi tiết lỗi
      const errorDetails = {
        message: error.message,
        code: error.code,
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data,
        isApiError: error.isApiError,
        retryCount: retryCount
      };

      logger.error(`[Chatbot] Transaction ID: ${transactionId}, Error:`, JSON.stringify(errorDetails, null, 2));

      // KHÔNG retry nếu:
      // 1. Đã đạt max retries
      // 2. Là API error (4xx) - không retry với client errors
      // 3. Là authentication error (401) - không retry
      // 4. Là rate limit error (429) - không retry ngay

      // CHỈ retry với:
      // 1. Network errors (ECONNABORTED, ETIMEDOUT)
      // 2. Server errors (5xx)
      // 3. Chưa đạt max retries

      const shouldRetry =
        !error.isApiError && // Không retry với API errors (4xx)
        retryCount < this.maxRetries && // Chưa đạt max retries
        (
          error.code === 'ECONNABORTED' || // Timeout
          error.code === 'ETIMEDOUT' || // Timeout
          error.code === 'ECONNREFUSED' || // Connection refused
          error.code === 'ENOTFOUND' || // DNS error
          (error.response?.status >= 500 && error.response?.status < 600) // Server errors (5xx)
        );

      if (shouldRetry) {
        const nextRetry = retryCount + 1;
        logger.info(`[Chatbot] Transaction ID: ${transactionId}, Retrying... (${nextRetry}/${this.maxRetries})`);
        await this.delay(500 * nextRetry); // Exponential backoff
        return this.callGeminiAPI(userMessage, orderData, nextRetry);
      }

      // Không retry - trả về error message
      let errorMessage = 'Xin lỗi, hệ thống đang gặp sự cố. Vui lòng thử lại sau.';

      if (error.response?.data?.error?.message) {
        errorMessage = `Lỗi API: ${error.response.data.error.message}`;
      } else if (error.response?.status === 400) {
        errorMessage = 'Yêu cầu không hợp lệ. Vui lòng thử lại.';
      } else if (error.response?.status === 401) {
        errorMessage = 'Lỗi xác thực API. Vui lòng liên hệ admin.';
      } else if (error.response?.status === 429) {
        errorMessage = 'Quá nhiều yêu cầu. Vui lòng thử lại sau vài phút.';
      } else if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        errorMessage = 'Kết nối quá thời gian. Vui lòng thử lại sau.';
      } else if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
        errorMessage = 'Không thể kết nối đến server. Vui lòng kiểm tra kết nối mạng.';
      }

      logger.info(`[Chatbot] Transaction ID: ${transactionId}, Final error after ${retryCount} retries: ${errorMessage}`);

      return {
        success: false,
        response: errorMessage,
        transactionId,
        error: error.message,
        responseTime: elapsedTime
      };
    }
  }

  /**
   * Delay helper cho retry
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Xử lý chat với context đơn hàng
   */
  async processChat(userMessage, orderData) {
    try {
      if (!userMessage || userMessage.trim().length === 0) {
        return {
          success: false,
          response: 'Xin chào! Tôi có thể giúp gì cho bạn về đơn hàng?'
        };
      }

      const result = await this.callGeminiAPI(userMessage.trim(), orderData);
      return result;

    } catch (error) {
      logger.error(`[Chatbot] Unexpected error: ${error.message}`);
      return {
        success: false,
        response: 'Xin lỗi, đã xảy ra lỗi không mong muốn. Vui lòng thử lại sau.',
        error: error.message
      };
    }
  }
}

module.exports = new ChatbotService();
