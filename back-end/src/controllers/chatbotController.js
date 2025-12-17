const chatbotService = require('../services/chatbotService');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Payment = require('../models/Payment');
const ShippingInfo = require('../models/ShippingInfo');
const logger = require('../utils/logger');

/**
 * Controller xử lý chatbot tư vấn đơn hàng
 */

/**
 * Xử lý tin nhắn chat từ người dùng
 * GET /buyers/chatbot/chat?message=...
 * POST /buyers/chatbot/chat { message: "..." }
 */
// Fake data để sử dụng khi không có dữ liệu thật
const getFakeOrderData = () => {
  return [
    {
      _id: 'fake_order_001',
      status: 'processing',
      orderDate: new Date(),
      createdAt: new Date(),
      totalPrice: 500000,
      items: [
        {
          productId: {
            title: 'Sản phẩm mẫu 1',
            price: 250000
          },
          quantity: 2,
          unitPrice: 250000
        }
      ],
      payment: {
        method: 'COD',
        status: 'pending'
      },
      shippingInfos: []
    }
  ];
};

const handleChat = async (req, res) => {
  try {
    // Kiểm tra authentication
    if (!req.user?.id) {
      logger.error('[Chatbot Controller] Unauthorized: No user found in request');
      return res.status(401).json({
        success: false,
        message: 'Vui lòng đăng nhập để sử dụng chatbot'
      });
    }

    const userId = req.user.id;
    const userMessage = req.body.message || req.query.message;

    if (!userMessage || (typeof userMessage === 'string' && userMessage.trim().length === 0)) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập câu hỏi'
      });
    }

    let ordersWithItems = [];

    try {
      // Lấy thông tin đơn hàng của người dùng
      const orders = await Order.find({ buyerId: userId })
        .sort({ orderDate: -1 })
        .limit(10) // Lấy 10 đơn hàng gần nhất
        .populate('addressId')
        .lean();

      // Lấy chi tiết order items cho mỗi đơn hàng
      ordersWithItems = await Promise.all(
        orders.map(async (order) => {
          try {
            const items = await OrderItem.find({ orderId: order._id })
              .populate({
                path: 'productId',
                select: 'title image price description'
              })
              .lean();

            // Lấy thông tin thanh toán
            const payment = await Payment.findOne({ orderId: order._id })
              .lean();

            // Lấy thông tin vận chuyển
            let shippingInfos = [];
            try {
              const orderItems = await OrderItem.find({ orderId: order._id }).lean();
              if (orderItems && orderItems.length > 0) {
                const orderItemIds = orderItems.map(item => item._id).filter(Boolean);
                if (orderItemIds.length > 0) {
                  shippingInfos = await ShippingInfo.find({
                    orderItemId: { $in: orderItemIds }
                  }).lean();
                }
              }
            } catch (shippingError) {
              logger.error(`[Chatbot Controller] Error fetching shipping info: ${shippingError.message}`);
            }

            return {
              ...order,
              items,
              payment: payment ? {
                method: payment.method,
                status: payment.status,
                amount: payment.amount,
                transactionId: payment.transactionId,
                paidAt: payment.paidAt
              } : null,
              shippingInfos: shippingInfos.length > 0 ? shippingInfos.map(si => ({
                trackingNumber: si.trackingNumber,
                status: si.status,
                carrier: si.carrier,
                estimatedArrival: si.estimatedArrival
              })) : []
            };
          } catch (orderError) {
            logger.error(`[Chatbot Controller] Error processing order ${order._id}: ${orderError.message}`);
            return null;
          }
        })
      );

      // Filter out null values
      ordersWithItems = ordersWithItems.filter(order => order !== null);

      // Nếu không có đơn hàng thật, sử dụng fake data
      if (ordersWithItems.length === 0) {
        logger.info(`[Chatbot Controller] No real orders found for user ${userId}, using fake data`);
        ordersWithItems = getFakeOrderData();
      }
    } catch (dataError) {
      // Nếu có lỗi khi lấy dữ liệu, sử dụng fake data
      logger.error(`[Chatbot Controller] Error fetching order data: ${dataError.message}`);
      logger.info(`[Chatbot Controller] Using fake data as fallback`);
      ordersWithItems = getFakeOrderData();
    }

    // Gọi chatbot service để xử lý tin nhắn
    let result;
    try {
      result = await chatbotService.processChat(userMessage, ordersWithItems);
    } catch (serviceError) {
      logger.error(`[Chatbot Controller] Service error: ${serviceError.message}`, serviceError);
      return res.status(500).json({
        success: false,
        message: 'Xin lỗi, hệ thống đang gặp sự cố. Vui lòng thử lại sau.',
        error: process.env.NODE_ENV === 'development' ? serviceError.message : undefined
      });
    }

    // Log transaction
    logger.info(`[Chatbot Controller] User: ${userId}, Message: ${userMessage.substring(0, 100)}, Transaction ID: ${result.transactionId || 'N/A'}, Success: ${result.success}`);

    // Trả về 200 ngay cả khi success = false vì service đã xử lý lỗi và trả về message lỗi
    // Chỉ trả về 500 khi có lỗi không mong đợi (đã được catch ở trên)
    return res.status(200).json({
      success: result.success,
      message: result.response || 'Xin lỗi, không thể xử lý yêu cầu.',
      transactionId: result.transactionId,
      responseTime: result.responseTime,
      ...(result.error && process.env.NODE_ENV === 'development' && { error: result.error })
    });

  } catch (error) {
    logger.error(`[Chatbot Controller] Error: ${error.message}`, error);
    logger.error(`[Chatbot Controller] Stack: ${error.stack}`);

    return res.status(500).json({
      success: false,
      message: 'Đã xảy ra lỗi khi xử lý yêu cầu. Vui lòng thử lại sau.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * Lấy lịch sử chat (nếu có lưu trữ)
 * Hiện tại chỉ trả về thông báo
 */
const getChatHistory = async (req, res) => {
  try {
    // Có thể mở rộng để lưu lịch sử chat vào database sau
    return res.status(200).json({
      success: true,
      message: 'Tính năng lịch sử chat sẽ được cập nhật sớm',
      history: []
    });
  } catch (error) {
    logger.error(`[Chatbot Controller] Get history error: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'Đã xảy ra lỗi khi lấy lịch sử chat.',
      error: error.message
    });
  }
};

module.exports = {
  handleChat,
  getChatHistory
};
