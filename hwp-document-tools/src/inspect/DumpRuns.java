import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.bodytext.Section;
import kr.dogfoot.hwplib.object.bodytext.paragraph.*;
import kr.dogfoot.hwplib.reader.HWPReader;
import java.util.*;
public class DumpRuns {
    public static void main(String[] a) throws Exception {
        HWPFile hwp = HWPReader.fromFile(a[0]);
        Map<Long,Integer> tally = new TreeMap<>();
        int multi = 0, i = 0;
        for (Section s : hwp.getBodyText().getSectionList())
            for (Paragraph p : s.getParagraphs()) {
                if (p.getCharShape() == null) { i++; continue; }
                var pairs = p.getCharShape().getPositonShapeIdPairList();
                if (pairs.size() > 1) {
                    multi++;
                    StringBuilder b = new StringBuilder();
                    for (var q : pairs) b.append(q.getPosition()).append(":cs").append(q.getShapeId()).append(" ");
                    String t = p.getText()==null ? "" : p.getText().getNormalString(0).replaceAll("\\s+"," ");
                    System.out.printf("p%03d [%s] %s%n", i, b.toString().trim(), t.substring(0, Math.min(60, t.length())));
                }
                for (var q : pairs) tally.merge(q.getShapeId(), 1, Integer::sum);
                i++;
            }
        System.out.println("문단 " + i + " · 여러 글자모양 쓴 문단 " + multi);
        System.out.println("글자모양 사용 횟수 " + tally);
    }
}
