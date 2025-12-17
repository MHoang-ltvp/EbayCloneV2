import { api } from '../../services/index';

/**
 * Service để gọi API chatbot tư vấn đơn hàng
 */
class ChatbotService {
  /**
   * Gửi tin nhắn đến chatbot
   * @param {string} message - Nội dung tin nhắn
   * @returns {Promise} Response từ chatbot
   */
  async sendMessage(message) {
    try {
      const response = await api.post('/buyers/chatbot/chat', {
        message: message
      });

      // Kiểm tra response data
      if (response.data) {
        return response.data;
      }

      throw new Error('Không nhận được phản hồi từ server.');
    } catch (error) {
      // Xử lý lỗi từ axios
      if (error.response) {
        // Server trả về response nhưng có lỗi
        const errorMessage = error.response.data?.message ||
          error.response.data?.error ||
          `Lỗi ${error.response.status}: ${error.response.statusText}`;
        throw new Error(errorMessage);
      } else if (error.request) {
        // Request được gửi nhưng không nhận được response
        throw new Error('Không thể kết nối đến server. Vui lòng kiểm tra kết nối mạng.');
      } else {
        // Lỗi khi setup request
        throw new Error(error.message || 'Đã xảy ra lỗi khi gửi tin nhắn. Vui lòng thử lại sau.');
      }
    }
  }

  /**
   * Lấy lịch sử chat (placeholder cho tương lai)
   * @returns {Promise} Lịch sử chat
   */
  async getChatHistory() {
    try {
      const response = await api.get('/buyers/chatbot/history');
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.message ||
        'Đã xảy ra lỗi khi lấy lịch sử chat.'
      );
    }
  }
}

export default new ChatbotService();
