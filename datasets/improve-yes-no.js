// Câu viết riêng để tìm chỗ máy nhầm “có” với “không”: lời khẳng định có chữ “không”, lời phủ định
// có chữ “rồi”, “có”, và các cặp chỉ khác nhau một tiếng. Thuộc bộ cải thiện, không dùng để báo cáo.
// Bốn câu rút khỏi bộ thực địa vì đã được xem để sửa luật, kèm chữ VNPT nghe được.
export const FROM_FIELD = {
  north: { not_done: 'Chưa, lát ăn xong bác uống|Lát ăn xong bác uống' },
  central: { deny: 'Nỏ có chi hết|Nó có chi hết' },
  south: {
    urgent:
      'Tui nói đớ lưỡi luôn rồi con|Tôi nói nhớ lưỡi luôn rồi con|Tay tui giơ lên hổng nổi|Tay tôi giơ lên không nổi',
  },
}
export const YES_NO = {
  north: {
    confirm:
      'Uống rồi, quên làm sao được|Có chứ, bác không quên đâu|Rồi, không bỏ bữa nào|Uống rồi, không phải lo|Sáng bác uống một lần rồi|Bác có uống, không thiếu viên nào|Ừ, uống từ lúc nãy cơ|Vừa nuốt xong viên thuốc|Cô con dâu cho uống rồi|Bác uống trước khi gọi cháu|Đã uống đâu vào đấy|Thuốc thì bác uống rồi|Uống rồi chứ sao lại chưa|Có, như mọi sáng thôi|Uống từ đời nào rồi|Bác vừa uống với cháo xong|Uống xong mới đi tập|Dĩ nhiên là rồi|Nhất định phải uống chứ, uống rồi|Bác tự lấy uống rồi',
    not_done:
      'Chưa, quên mất rồi|Trưa rồi mà vẫn chưa uống|Bác đã uống đâu|Đã kịp uống đâu cháu|Có uống đâu cháu|Hôm nay bác bỏ mất rồi|Thuốc để trên bàn, chưa đụng tới|Sáng dậy muộn nên chưa uống|Còn phải ăn đã, chưa uống|Bác không uống hôm nay|Vẫn còn nguyên vỉ, chưa uống|Ấy chết, bác chưa|Chưa cháu, bác lại quên|Bác tưởng uống rồi mà chưa|Chưa có ai lấy thuốc cho bác|Nào đã uống|Chưa được viên nào|Định uống mà lại quên|Hôm nay thì chưa kịp|Uống gì đâu cháu',
    deny: 'Có thấy gì đâu cháu|Không, đầu óc tỉnh táo|Đã hết từ sáng rồi|Làm gì có chuyện đó|Có còn đâu|Không có dấu hiệu gì|Bác có bị sao đâu|Hôm nay thì hết rồi|Chẳng còn gì cả|Không, hôm nay êm rồi|Hoàn toàn không|Không thấy bị nữa|Hết từ tối qua rồi|Đâu có, bác vẫn bình thường|Không hề có',
    better:
      'Không còn nặng như hôm qua|Không đến nỗi như hôm trước|Đỡ rồi, không sao đâu|Hôm nay đỡ thật|Đã thấy đỡ hơn|Bớt được nhiều cháu ạ|Cũng có đỡ|Có khá hơn đấy',
    same: 'Đã đỡ đâu cháu|Có đỡ đâu|Đỡ gì mà đỡ|Chưa đỡ được tí nào|Nào đã đỡ|Không đỡ hơn là mấy|Uống rồi mà chưa đỡ|Vẫn thế chứ có đỡ đâu',
  },
  central: {
    confirm:
      'Uống rồi, quên răng được con|Có chớ, tui không quên mô|Rồi, không bỏ bữa mô hết|Uống rồi, khỏi phải lo mô|Khi sáng tui uống rồi con|Tui có uống, không thiếu viên mô|Ừ, uống khi nãy rồi|Mới nuốt xong viên thuốc nì|Con dâu cho uống rồi|Tui uống trước khi con gọi|Uống đàng hoàng rồi con hè|Thuốc thì tui uống rồi|Uống rồi chớ răng chưa|Có, như mọi bữa thôi|Uống từ hồi mô rồi con|Vừa uống với cháo xong nì|Uống xong mới ra vườn|Dạ có, uống rồi con hí|Mệ uống khi gà gáy rồi|Tui tự lấy uống rồi',
    not_done:
      'Chưa, quên mất rồi con|Trưa rồi mà chưa uống|Tui đã uống mô|Đã kịp uống mô con|Có uống mô con|Bữa ni tui bỏ mất rồi|Thuốc còn để đó, chưa rớ tới|Dậy trễ nên chưa uống|Còn phải ăn đã, chưa uống mô|Tui không uống bữa ni|Còn nguyên vỉ, chưa uống|Chết cha, tui chưa|Chưa con, tui lại quên|Tui tưởng uống rồi mà chưa|Chưa ai lấy thuốc cho tui|Nỏ uống viên mô|Chưa được viên mô|Định uống mà quên tuốt|Tui nỏ uống chi hết|Uống chi mô con',
    deny: 'Có thấy chi mô|Không, trong người tỉnh táo|Hết từ khi sáng rồi|Làm chi có chuyện nớ|Có còn mô|Nỏ thấy bị chi|Tui có bị răng mô|Bữa ni thì hết rồi|Nỏ còn chi cả|Không, bữa ni êm rồi|Nỏ bị răng hết|Không thấy bị nữa mô|Hết từ tối qua rồi con|Mô có, tui vẫn bình thường|Nỏ có răng mô',
    better:
      'Không còn nặng như bữa qua|Không đến nỗi như bữa trước|Đỡ rồi, không răng mô|Bữa ni đỡ thiệt|Đã thấy đỡ hơn con|Bớt được nhiều con nờ|Cũng có đỡ con|Có khá hơn đó con',
    same: 'Đã đỡ mô con|Có đỡ mô|Đỡ chi mà đỡ|Chưa đỡ được chút mô|Nỏ thấy đỡ|Nỏ đỡ hơn mấy|Uống rồi mà chưa đỡ con|Vẫn rứa chớ có đỡ mô',
  },
  south: {
    confirm:
      'Uống rồi, quên sao được con|Có chớ, bác hổng quên đâu|Rồi, hổng bỏ bữa nào|Uống rồi, khỏi lo nghen|Hồi sáng uống một lần rồi con|Tui có uống, hổng thiếu viên nào|Ừa, uống nãy rồi|Mới nuốt xong viên thuốc nè|Con dâu đưa uống rồi|Tui uống trước khi con gọi đó|Uống đâu đó xong xuôi rồi|Thuốc hả, uống rồi|Uống rồi chớ sao chưa|Có, như mọi bữa vậy đó|Uống lâu rồi con ơi|Mới uống với cháo xong nè|Uống xong mới đi bộ đó|Dĩ nhiên là rồi con|Có uống mà con|Tui tự lấy uống rồi nè',
    not_done:
      'Chưa, quên mất tiêu rồi|Trưa trật rồi mà chưa uống|Tui đã uống đâu|Có kịp uống đâu con|Có uống đâu con|Bữa nay bác bỏ mất rồi|Thuốc để trên bàn, chưa rớ tới|Dậy trễ nên chưa uống con|Còn phải ăn đã, chưa uống đâu|Bữa nay tui hổng uống|Còn nguyên vỉ hà, chưa uống|Chết cha, chưa uống|Chưa con, bác lại quên|Tưởng uống rồi mà chưa|Chưa ai lấy thuốc cho tui hết|Hổng uống viên nào|Chưa được viên nào con|Tính uống mà quên|Hổng có kịp uống|Uống gì đâu con',
    deny: 'Có thấy gì đâu con|Hông, trong người tỉnh queo|Hết từ hồi sáng rồi|Làm gì có chuyện đó con|Có còn đâu con|Hổng thấy bị gì|Tui có bị sao đâu|Bữa nay hết rồi|Hổng còn gì hết|Hông, bữa nay êm rồi|Hổng bị sao hết|Hổng thấy bị nữa|Hết từ tối qua rồi con ơi|Đâu có, tui vẫn bình thường|Hổng hề có',
    better:
      'Hổng còn nặng như hôm qua|Hổng đến nỗi như bữa trước|Đỡ rồi, hổng sao đâu|Bữa nay đỡ thiệt|Đã thấy đỡ hơn rồi con|Bớt được nhiều nghen|Cũng có đỡ con ơi|Có khá hơn đó con ơi',
    same: 'Đã đỡ đâu con|Có đỡ đâu con|Đỡ gì mà đỡ con|Chưa đỡ được miếng nào|Hổng thấy đỡ|Hổng đỡ hơn bao nhiêu|Uống rồi mà hổng đỡ|Cũng vậy chớ có đỡ đâu',
  },
}
