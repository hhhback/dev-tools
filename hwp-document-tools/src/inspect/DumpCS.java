import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.docinfo.CharShape;
import kr.dogfoot.hwplib.reader.HWPReader;
public class DumpCS {
    public static void main(String[] a) throws Exception {
        HWPFile hwp = HWPReader.fromFile(a[0]);
        int i = 0;
        for (CharShape cs : hwp.getDocInfo().getCharShapeList()) {
            System.out.printf("cs=%-3d size=%-6.1f bold=%-5b italic=%-5b color=%06X face=%d%n",
                i++, cs.getBaseSize()/100.0, cs.getProperty().isBold(), cs.getProperty().isItalic(),
                cs.getCharColor().getValue(), cs.getFaceNameIds().getHangul());
        }
    }
}
